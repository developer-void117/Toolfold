#include <windows.h>
#include <commctrl.h>
#include <shellapi.h>
#include <shlobj.h>

#include <algorithm>
#include <string>
#include <vector>

#include "install.h"
#include "log.h"
#include "updater.h"
#include "util.h"
#include "window.h"

std::wstring Widen(const std::string& utf8) {
    std::wstring out(static_cast<size_t>(MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()),
                                                             nullptr, 0)), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), out.data(),
                        static_cast<int>(out.size()));
    return out;
}

std::wstring ExePath() {
    static const std::wstring path = [] {
        std::wstring buffer(32768, L'\0');
        buffer.resize(GetModuleFileNameW(nullptr, buffer.data(), static_cast<DWORD>(buffer.size())));
        return buffer;
    }();
    return path;
}

namespace {

std::vector<std::wstring> Arguments() {
    int count = 0;
    wchar_t** args = CommandLineToArgvW(GetCommandLineW(), &count);
    std::vector<std::wstring> result;
    for (int i = 1; args && i < count; ++i) result.emplace_back(args[i]);
    LocalFree(args);
    return result;
}

// Asks a running copy to close and waits until it has.
void StopRunningCopy() {
    for (const wchar_t* name : {kWindowClass, kOldWindowClass}) {
        HWND running = FindWindowW(name, nullptr);
        if (!running) continue;
        DWORD id = 0;
        GetWindowThreadProcessId(running, &id);
        UniqueHandle process(OpenProcess(SYNCHRONIZE, FALSE, id));
        PostMessageW(running, WM_CLOSE, 0, 0);
        if (process) WaitForSingleObject(process.get(), 10000);
    }
}

int Ask(const wchar_t* title, const wchar_t* text, const std::vector<TASKDIALOG_BUTTON>& buttons) {
    TASKDIALOGCONFIG config{sizeof(config)};
    config.hInstance = GetModuleHandleW(nullptr);
    config.dwFlags = TDF_USE_COMMAND_LINKS | TDF_ALLOW_DIALOG_CANCELLATION;
    config.pszWindowTitle = L"Toolfold";
    config.pszMainIcon = MAKEINTRESOURCEW(IDI_APP);
    config.pszMainInstruction = title;
    config.pszContent = text;
    config.pButtons = buttons.data();
    config.cButtons = static_cast<UINT>(buttons.size());
    config.dwCommonButtons = TDCBF_CANCEL_BUTTON;
    int choice = IDCANCEL;
    Ok(TaskDialogIndirect(&config, &choice, nullptr, nullptr), L"TaskDialog");
    return choice;
}

int Main(HINSTANCE instance) {
    const std::vector<std::wstring> args = Arguments();
    const auto has = [&](const wchar_t* name) { return std::find(args.begin(), args.end(), name) != args.end(); };

    if (has(L"--uninstall")) {
        const int choice = has(L"--quiet") ? IDYES : Ask(L"Uninstall Toolfold?",
                               L"This removes the app, its shortcuts and the files listed under Saved files. "
                               L"Files you downloaded to your own folders are kept.",
                               {{IDYES, L"Uninstall"}});
        if (choice == IDYES) {
            StopRunningCopy();
            Uninstall();
        }
        return 0;
    }
    for (size_t i = 0; i + 1 < args.size(); ++i) {
        if (args[i] != L"--wait-for") continue;
        // The previous copy is closing after an update or install.
        UniqueHandle old(OpenProcess(SYNCHRONIZE, FALSE, wcstoul(args[i + 1].c_str(), nullptr, 10)));
        if (old) WaitForSingleObject(old.get(), 10000);
        DeleteOldVersion();
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, nullptr, nullptr);
    }

    if (RunningOldCopy()) { // Just updated from the app's old name.
        StopRunningCopy();
        std::wstring error;
        if (Install(error) && StartInstalledCopy()) return 0;
    } else if (!RunningInstalledCopy() && !has(L"--portable")) {
        const int choice = has(L"--install") ? IDYES : Ask(L"Install Toolfold?",
                               L"Installing adds a Desktop and Start menu shortcut. It does not need administrator "
                               L"rights, and you can uninstall it from Windows Settings.",
                               {{IDYES, L"Install"}, {IDNO, L"Run once without installing"}});
        if (choice == IDCANCEL) return 0;
        if (choice == IDYES) {
            StopRunningCopy();
            std::wstring error;
            const bool installed = Install(error);
            if (!error.empty()) MessageBoxW(nullptr, error.c_str(), L"Toolfold", MB_OK | MB_ICONWARNING);
            if (installed) StartInstalledCopy();
            return installed ? 0 : 1;
        }
    }

    UniqueHandle mutex(CreateMutexW(nullptr, TRUE, L"Local\\" APP_ID L".Instance"));
    if (!mutex) return 1;
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        if (HWND running = FindWindowW(kWindowClass, nullptr)) {
            DWORD id = 0;
            GetWindowThreadProcessId(running, &id);
            AllowSetForegroundWindow(id);
            PostMessageW(running, WM_APP_SHOW, 0, 0);
        }
        return 0;
    }
    if (RunningInstalledCopy()) RemoveOldCopy();
    Log(L"Toolfold " APP_VERSION L" started");
    return RunWindow(instance);
}

}  // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int) {
    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE))) return 1;
    const int result = Main(instance);
    CoUninitialize();
    return result;
}
