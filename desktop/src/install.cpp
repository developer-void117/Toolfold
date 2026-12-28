#include "install.h"

#include <shlobj.h>

#include "log.h"
#include "util.h"

namespace fs = std::filesystem;

namespace {

constexpr wchar_t kUninstallKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" APP_ID;

fs::path KnownFolder(REFKNOWNFOLDERID id) {
    PWSTR text = nullptr;
    fs::path result;
    if (SUCCEEDED(SHGetKnownFolderPath(id, KF_FLAG_CREATE, nullptr, &text))) result = text;
    CoTaskMemFree(text);
    return result;
}

fs::path DirOf(const wchar_t* id) {
    const fs::path base = KnownFolder(FOLDERID_LocalAppData);
    return base.empty() ? fs::path{} : base / L"Programs" / id;
}

fs::path InstallDir() { return DirOf(APP_ID); }

fs::path InstalledExe() { return InstallDir() / APP_ID L".exe"; }

fs::path OldExe() { return DirOf(OLD_ID) / OLD_ID L".exe"; }

fs::path ShortcutIn(REFKNOWNFOLDERID id, const wchar_t* name = APP_ID L".lnk") {
    const fs::path folder = KnownFolder(id);
    return folder.empty() ? fs::path{} : folder / name;
}

bool CreateShortcut(const fs::path& link, const fs::path& target) {
    ComPtr<IShellLinkW> shell;
    ComPtr<IPersistFile> file;
    return !link.empty() &&
           Ok(CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&shell)), L"ShellLink") &&
           Ok(shell->SetPath(target.c_str()), L"SetPath") &&
           Ok(shell->SetWorkingDirectory(target.parent_path().c_str()), L"SetWorkingDirectory") &&
           Ok(shell->SetDescription(L"File tools that work on your PC"), L"SetDescription") && Ok(shell.As(&file), L"IPersistFile") &&
           Ok(file->Save(link.c_str(), TRUE), L"Saving the shortcut");
}

void SetValue(const wchar_t* name, const std::wstring& text) {
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, name, REG_SZ, text.c_str(),
                    static_cast<DWORD>((text.size() + 1) * sizeof(wchar_t)));
}

bool Launch(const std::wstring& exe, std::wstring command, DWORD flags) {
    STARTUPINFOW si{sizeof(si)};
    PROCESS_INFORMATION pi{};
    if (!CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, FALSE, flags, nullptr, nullptr, &si, &pi)) {
        Log(L"Starting %s failed: %lu", exe.c_str(), GetLastError());
        return false;
    }
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return true;
}

}  // namespace

bool RunningInstalledCopy() { return SamePath(ExePath(), InstalledExe().wstring()); }

bool RunningOldCopy() { return SamePath(ExePath(), OldExe().wstring()); }

bool OldCopyInstalled() {
    std::error_code ec;
    return fs::exists(OldExe(), ec);
}

void RemoveOldCopy() {
    std::error_code ec;
    if (!OldCopyInstalled()) return;
    // A copy pinned to the taskbar keeps its place and opens the new one.
    const fs::path pinned = KnownFolder(FOLDERID_RoamingAppData) /
                            L"Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar" / OLD_ID L".lnk";
    if (fs::exists(pinned, ec)) CreateShortcut(pinned, InstalledExe());
    fs::remove(ShortcutIn(FOLDERID_Desktop, OLD_ID L".lnk"), ec);
    fs::remove(ShortcutIn(FOLDERID_Programs, OLD_ID L".lnk"), ec);
    RegDeleteTreeW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" OLD_ID);
    // Only names the app creates. The exe may need a moment to be let go.
    const fs::path exe = OldExe();
    for (int i = 0; i < 20; ++i) {
        fs::remove(exe, ec);
        if (!ec) break;
        Sleep(250);
    }
    fs::remove(exe.wstring() + L".old", ec);
    fs::remove(exe.parent_path(), ec);
    if (const fs::path data = KnownFolder(FOLDERID_LocalAppData) / OLD_ID; !fs::exists(data / L"WebView", ec)) {
        for (const wchar_t* name : {L"window.dat", L"theme.dat", L"log.txt", L"log.old.txt"}) fs::remove(data / name, ec);
        fs::remove(data, ec);
    }
    Log(L"Moved over from %s", OLD_ID);
}

bool Install(std::wstring& error) {
    const fs::path target = InstalledExe();
    std::error_code ec;
    fs::create_directories(target.parent_path(), ec);
    if (!CopyFileW(ExePath().c_str(), target.c_str(), FALSE)) {
        Log(L"Installing failed: %lu", GetLastError());
        error = L"The app could not be copied to " + target.parent_path().wstring() + L".";
        return false;
    }
    // The user already agreed to run this file; do not ask again for the copy.
    DeleteFileW((target.wstring() + L":Zone.Identifier").c_str());

    CreateShortcut(ShortcutIn(FOLDERID_Programs), target);
    if (!CreateShortcut(ShortcutIn(FOLDERID_Desktop), target)) {
        error = L"The app was installed, but the Desktop shortcut could not be created. Open it from the Start menu.";
    }

    SetValue(L"DisplayName", APP_ID);
    SetValue(L"DisplayIcon", target.wstring());
    SetValue(L"Publisher", L"developer-void117");
    SetValue(L"InstallLocation", target.parent_path().wstring());
    SetValue(L"UninstallString", L"\"" + target.wstring() + L"\" --uninstall");
    const DWORD one = 1;
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, L"NoModify", REG_DWORD, &one, sizeof(one));
    RegSetKeyValueW(HKEY_CURRENT_USER, kUninstallKey, L"NoRepair", REG_DWORD, &one, sizeof(one));
    Log(L"Installed to %s", target.c_str());
    return true;
}

bool StartInstalledCopy() {
    const std::wstring exe = InstalledExe().wstring();
    return Launch(exe, L"\"" + exe + L"\" --wait-for " + std::to_wstring(GetCurrentProcessId()), 0);
}

void Uninstall() {
    DeleteFileW(ShortcutIn(FOLDERID_Desktop).c_str());
    DeleteFileW(ShortcutIn(FOLDERID_Programs).c_str());
    RegDeleteTreeW(HKEY_CURRENT_USER, kUninstallKey);

    // Only names this app creates, so nothing else can be lost.
    if (const fs::path data = DataDir(); !data.empty()) {
        std::error_code ec;
        // The browser engine may need a moment to let go of its files.
        for (int i = 0; i < 20 && fs::exists(data / L"WebView", ec); ++i) {
            fs::remove_all(data / L"WebView", ec);
            if (ec) Sleep(250);
        }
        for (const wchar_t* name : {L"window.dat", L"theme.dat", L"log.txt", L"log.old.txt"}) fs::remove(data / name, ec);
        fs::remove(data, ec);
    }

    // A running exe cannot delete itself, so cmd does it a moment later.
    if (!RunningInstalledCopy()) return;
    const std::wstring exe = InstalledExe().wstring();
    wchar_t system[MAX_PATH];
    GetSystemDirectoryW(system, MAX_PATH);
    const std::wstring cmd = std::wstring(system) + L"\\cmd.exe";
    SetCurrentDirectoryW(system);
    Launch(cmd,
           L"cmd.exe /d /c \"ping -n 3 127.0.0.1 >nul & del /q \"" + exe + L"\" \"" + exe + L".old\" & rmdir \"" +
               InstallDir().wstring() + L"\"\"",
           CREATE_NO_WINDOW);
}
