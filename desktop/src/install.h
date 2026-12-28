#pragma once
#include <string>

// Per-user install: a copy in %LOCALAPPDATA%\Programs\Toolfold, Desktop and
// Start menu shortcuts, and an entry in Settings > Apps. No administrator rights.
bool RunningInstalledCopy();
bool Install(std::wstring& error);
bool StartInstalledCopy();

// The app was called something else before (OLD_ID). An update puts the new version in the old
// place; it then installs itself under the new name and clears away the old one.
bool RunningOldCopy();
bool OldCopyInstalled();
void RemoveOldCopy();

// Removes everything Install made and what the app stored. Never files the user downloaded.
void Uninstall();
