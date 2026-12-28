#pragma once
#include <windows.h>
#include <filesystem>

// %LOCALAPPDATA%\Toolfold, created on first use. Empty if unavailable.
const std::filesystem::path& DataDir();

// Appends one line to log.txt. At 256 KB the file becomes log.old.txt, so the
// two files together never use more than about 512 KB.
void Log(_Printf_format_string_ const wchar_t* format, ...);

// Logs a failed HRESULT and returns whether it succeeded.
bool Ok(HRESULT hr, const wchar_t* what);
