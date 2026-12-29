#include "updater.h"

#include <bcrypt.h>
#include <winhttp.h>

#include <array>
#include <atomic>
#include <cstdio>
#include <functional>
#include <memory>
#include <thread>
#include <vector>

#include "install.h"
#include "json.h"
#include "log.h"
#include "util.h"

namespace {

constexpr wchar_t kApiPath[] = L"/repos/" UPDATE_REPO L"/releases/latest";
constexpr wchar_t kDownloadPrefix[] = L"https://github.com/" UPDATE_REPO L"/releases/download/";
constexpr size_t kMaxReply = 2 * 1024 * 1024;
constexpr size_t kMaxExe = 128 * 1024 * 1024;
constexpr int kTries = 6;
std::atomic<bool> cancelled = false;

// Tests can build a copy that asks a server on this PC instead of GitHub.
#ifdef UPDATE_TEST_PORT
constexpr INTERNET_PORT kPort = UPDATE_TEST_PORT;
constexpr DWORD kSecure = 0;
#else
constexpr INTERNET_PORT kPort = INTERNET_DEFAULT_HTTPS_PORT;
constexpr DWORD kSecure = WINHTTP_FLAG_SECURE;
#endif

struct InternetCloser {
    void operator()(void* h) const { WinHttpCloseHandle(h); }
};
using Internet = std::unique_ptr<void, InternetCloser>;

// Returns the HTTP status, or 0 if there was no usable answer. When `body` already holds the start of
// the file, only the rest is asked for.
DWORD Get(const std::wstring& address, const std::wstring& path, size_t limit, std::string& body,
          const std::function<void(size_t)>& progress = {}) {
#ifdef UPDATE_TEST_PORT
    const std::wstring host = address.empty() ? address : L"127.0.0.1";
#else
    const std::wstring& host = address;
#endif
    Internet session(WinHttpOpen(L"Toolfold", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, nullptr, nullptr, 0));
    if (!session) return 0;
    WinHttpSetTimeouts(session.get(), 10000, 10000, 15000, 30000);
    Internet connection(WinHttpConnect(session.get(), host.c_str(), kPort, 0));
    if (!connection) return 0;
    Internet request(WinHttpOpenRequest(connection.get(), L"GET", path.c_str(), nullptr, WINHTTP_NO_REFERER,
                                        WINHTTP_DEFAULT_ACCEPT_TYPES, kSecure));
    const std::wstring range = body.empty() ? L"" : L"Range: bytes=" + std::to_wstring(body.size()) + L"-";
    if (!request || !WinHttpSendRequest(request.get(), range.empty() ? WINHTTP_NO_ADDITIONAL_HEADERS : range.c_str(),
                                        range.empty() ? 0 : static_cast<DWORD>(range.size()), nullptr, 0, 0, 0) ||
        !WinHttpReceiveResponse(request.get(), nullptr)) {
        Log(L"Update request failed: %lu", GetLastError());
        return 0;
    }
    DWORD status = 0, size = sizeof(status);
    if (!WinHttpQueryHeaders(request.get(), WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, nullptr, &status,
                             &size, nullptr)) {
        return 0;
    }
    if (status != 206) body.clear();  // The server sent the whole file.
    std::vector<char> chunk(64 * 1024);
    for (;;) {
        if (progress && cancelled) return 0;
        DWORD read = 0;
        if (!WinHttpReadData(request.get(), chunk.data(), static_cast<DWORD>(chunk.size()), &read)) return 0;
        if (read == 0) return status;
        if (body.size() + read > limit) return 0;
        body.append(chunk.data(), read);
        if (progress && status < 300) progress(body.size());
    }
}

std::array<int, 3> ParseVersion(const std::wstring& text) {
    std::array<int, 3> v{};
    swscanf_s(text.c_str() + (!text.empty() && text[0] == L'v' ? 1 : 0), L"%d.%d.%d", &v[0], &v[1], &v[2]);
    return v;
}

std::wstring Sha256(const std::string& data) {
    BYTE hash[32];
    if (BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0,
                   reinterpret_cast<PUCHAR>(const_cast<char*>(data.data())), static_cast<ULONG>(data.size()), hash,
                   sizeof(hash)) != 0) {
        return {};
    }
    std::wstring hex;
    for (const BYTE b : hash) {
        wchar_t pair[3];
        swprintf_s(pair, L"%02x", b);
        hex += pair;
    }
    return hex;
}

UpdateResult Failure(std::wstring message) {
    UpdateResult r;
    r.message = std::move(message);
    return r;
}

UpdateResult Check() {
    std::string body;
    const DWORD status = Get(L"api.github.com", kApiPath, kMaxReply, body);
    if (status == 0) return Failure(L"Could not reach GitHub. Check your internet connection and try again.");
    if (status == 404) return Failure(L"No public release was found on GitHub.");
    if (status == 403 || status == 429) return Failure(L"GitHub is limiting requests. Try again in an hour.");
    const auto json = status == 200 ? Json::Parse(body) : std::nullopt;
    if (!json) return Failure(L"GitHub sent an unexpected answer. Try again later.");

    UpdateResult r;
    r.version = json->Text(L"tag_name");
    r.notes = json->Text(L"body");
    if (ParseVersion(r.version) <= ParseVersion(APP_VERSION)) {
        r.kind = UpdateResult::Kind::UpToDate;
        return r;
    }
    if (const Json* assets = json->Find(L"assets")) {
        for (const Json& asset : assets->items) {
            if (asset.Text(L"name") != UPDATE_ASSET) continue;
            r.url = asset.Text(L"browser_download_url");
            if (const Json* bytes = asset.Find(L"size")) r.size = static_cast<size_t>(bytes->number);
            const std::wstring digest = asset.Text(L"digest");
            if (digest.starts_with(L"sha256:")) r.sha256 = digest.substr(7);
        }
    }
    if (!r.url.starts_with(kDownloadPrefix) || r.sha256.size() != 64) {
        return Failure(L"Version " + r.version + L" has no file this app can check and install.");
    }
    r.kind = UpdateResult::Kind::Available;
    return r;
}

void Post(HWND window, UpdateResult result) {
    auto owned = std::make_unique<UpdateResult>(std::move(result));
    if (PostMessageW(window, WM_APP_UPDATE, 0, reinterpret_cast<LPARAM>(owned.get()))) owned.release();
}

UpdateResult Stopped() {
    UpdateResult r;
    r.kind = UpdateResult::Kind::Cancelled;
    return r;
}

UpdateResult Install(HWND window, const UpdateResult& update) {
    std::string exe;
    ULONGLONG last = 0;
    const auto progress = [&](size_t done) {
        if (GetTickCount64() - last < 150) return;
        last = GetTickCount64();
        UpdateResult r;
        r.kind = UpdateResult::Kind::Progress;
        r.version = update.version;
        r.size = update.size;
        r.done = done;
        Post(window, std::move(r));
    };
    const std::wstring path = update.url.substr(wcslen(L"https://github.com"));
    // A dropped connection carries on from where it stopped.
    for (int i = 0;; ++i) {
        const size_t before = exe.size();
        const DWORD status = Get(L"github.com", path, kMaxExe, exe, progress);
        if (cancelled) return Stopped();
        if (status == 200 || status == 206) {
            // A server that hangs up early looks the same as the end of the file, so the hash decides.
            if (SamePath(Sha256(exe), update.sha256)) break;
            if (!update.size || exe.size() >= update.size) exe.clear();
        } else if (status == 416) {
            exe.clear();
        }
        if (exe.size() > before) i = 0;  // It is getting somewhere.
        if (i + 1 >= kTries) return Failure(L"The download did not finish. Check your internet connection and try again.");
        Log(L"Download stopped at %zu bytes (status %lu), trying again", exe.size(), status);
        for (int wait = 0; wait < 20 && !cancelled; ++wait) Sleep(50 * (i + 1));
        if (cancelled) return Stopped();
    }
    if (!SamePath(Sha256(exe), update.sha256) || !exe.starts_with("MZ")) {
        return Failure(L"The downloaded file did not match GitHub's checksum, so it was not installed.");
    }

    const std::wstring current = ExePath(), fresh = current + L".new", old = current + L".old";
    {
        UniqueHandle file(CreateFileW(fresh.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS,
                                      FILE_ATTRIBUTE_NORMAL, nullptr));
        DWORD written = 0;
        if (file.get() == INVALID_HANDLE_VALUE ||
            !WriteFile(file.get(), exe.data(), static_cast<DWORD>(exe.size()), &written, nullptr) ||
            written != exe.size()) {
            file.reset();
            DeleteFileW(fresh.c_str());
            return Failure(L"The new version could not be saved next to the app. Check that the folder is writable.");
        }
    }
    // A running exe cannot be overwritten, but it can be renamed.
    if (!MoveFileExW(current.c_str(), old.c_str(), MOVEFILE_REPLACE_EXISTING)) {
        DeleteFileW(fresh.c_str());
        return Failure(L"The current version could not be replaced.");
    }
    if (!MoveFileExW(fresh.c_str(), current.c_str(), 0)) {
        MoveFileExW(old.c_str(), current.c_str(), 0);
        DeleteFileW(fresh.c_str());
        return Failure(L"The current version could not be replaced.");
    }
    Log(L"Installed %s", update.version.c_str());
    UpdateResult r = update;
    r.kind = UpdateResult::Kind::Installed;
    return r;
}

}  // namespace

void CheckForUpdate(HWND window) {
    std::thread([window] { Post(window, Check()); }).detach();
}

void InstallUpdate(HWND window, const UpdateResult& update) {
    cancelled = false;
    std::thread([window, update] { Post(window, Install(window, update)); }).detach();
}

void CancelUpdate() { cancelled = true; }

bool StartUpdatedApp() {
    std::wstring command = L"\"" + ExePath() + L"\" --wait-for " + std::to_wstring(GetCurrentProcessId());
    if (!RunningInstalledCopy()) command += L" --portable";  // Do not ask about installing again.
    STARTUPINFOW si{sizeof(si)};
    PROCESS_INFORMATION pi{};
    if (!CreateProcessW(ExePath().c_str(), command.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) {
        Log(L"Starting the new version failed: %lu", GetLastError());
        return false;
    }
    AllowSetForegroundWindow(pi.dwProcessId);  // So the new window comes to the front.
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return true;
}

void DeleteOldVersion() { DeleteFileW((ExePath() + L".old").c_str()); }
