#include "log.h"

#include "install.h"

#include <knownfolders.h>
#include <shlobj.h>

#include <cstdarg>
#include <cstdio>
#include <mutex>

namespace {
constexpr LONGLONG kMaxLogBytes = 256 * 1024;
std::mutex g_mutex;
}

const std::filesystem::path& DataDir() {
    static const std::filesystem::path dir = [] {
        std::filesystem::path result;
        PWSTR base = nullptr;
        if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &base))) {
            result = std::filesystem::path(base) / APP_ID;
            std::error_code ec;
            std::filesystem::create_directories(result, ec);
            if (ec) result.clear();
            // Saved files made under the app's old name come along. A run-once copy leaves an installed one alone.
            const std::filesystem::path before = std::filesystem::path(base) / OLD_ID;
            if (!ec && std::filesystem::exists(before / L"WebView", ec) && !std::filesystem::exists(result / L"WebView", ec) &&
                (RunningInstalledCopy() || RunningOldCopy() || !OldCopyInstalled())) {
                // The browser engine may need a moment to let go of its files.
                for (int i = 0; i < 40; ++i) {
                    std::filesystem::rename(before / L"WebView", result / L"WebView", ec);
                    if (!ec) break;
                    Sleep(250);
                }
                if (ec) {
                    result = before;  // Still in use: work from the old folder and try again next time.
                } else {
                    for (const wchar_t* name : {L"window.dat", L"theme.dat"}) std::filesystem::rename(before / name, result / name, ec);
                }
            }
        }
        CoTaskMemFree(base);
        return result;
    }();
    return dir;
}

void Log(const wchar_t* format, ...) {
    wchar_t message[1024];
    va_list args;
    va_start(args, format);
    _vsnwprintf_s(message, _TRUNCATE, format, args);
    va_end(args);

    SYSTEMTIME t;
    GetLocalTime(&t);
    wchar_t line[1100];
    _snwprintf_s(line, _TRUNCATE, L"%04u-%02u-%02u %02u:%02u:%02u.%03u  %s\r\n", t.wYear, t.wMonth,
                 t.wDay, t.wHour, t.wMinute, t.wSecond, t.wMilliseconds, message);

    char utf8[3400];
    const int bytes = WideCharToMultiByte(CP_UTF8, 0, line, -1, utf8, sizeof(utf8), nullptr, nullptr);
    if (bytes <= 1 || DataDir().empty()) return;

    std::scoped_lock lock(g_mutex);
    const auto path = DataDir() / L"log.txt";
    HANDLE file = CreateFileW(path.c_str(), FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                              nullptr, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return;
    DWORD written = 0;
    WriteFile(file, utf8, static_cast<DWORD>(bytes - 1), &written, nullptr);
    LARGE_INTEGER size{};
    GetFileSizeEx(file, &size);
    CloseHandle(file);
    if (size.QuadPart > kMaxLogBytes) {
        MoveFileExW(path.c_str(), (DataDir() / L"log.old.txt").c_str(), MOVEFILE_REPLACE_EXISTING);
    }
}

bool Ok(HRESULT hr, const wchar_t* what) {
    if (SUCCEEDED(hr)) return true;
    Log(L"%s failed: 0x%08lX", what, static_cast<unsigned long>(hr));
    return false;
}
