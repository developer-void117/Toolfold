#pragma once
#include <windows.h>

#include <string>

struct UpdateResult {
    enum class Kind { UpToDate, Available, Progress, Installed, Cancelled, Failed };
    Kind kind = Kind::Failed;
    std::wstring version;
    std::wstring url;
    std::wstring sha256;
    std::wstring message;  // For Failed.
    std::wstring notes;    // What the release says is new.
    size_t size = 0;       // Bytes in the download.
    size_t done = 0;       // For Progress.
};

// The only code that uses the network. It runs when the user clicks the button, or at the start
// if they turned that on in Settings.
// Both run in the background and post WM_APP_UPDATE to `window`.
void CheckForUpdate(HWND window);
void InstallUpdate(HWND window, const UpdateResult& update);
void CancelUpdate();

// Starts the exe that InstallUpdate put in place; it waits for this process to end.
bool StartUpdatedApp();
void DeleteOldVersion();
