#pragma once
#include <windows.h>
#include <wrl/client.h>

#include <memory>
#include <string>

using Microsoft::WRL::ComPtr;

struct HandleCloser {
    void operator()(HANDLE h) const {
        if (h && h != INVALID_HANDLE_VALUE) CloseHandle(h);
    }
};
using UniqueHandle = std::unique_ptr<void, HandleCloser>;

inline bool SamePath(const std::wstring& a, const std::wstring& b) {
    return CompareStringOrdinal(a.c_str(), -1, b.c_str(), -1, TRUE) == CSTR_EQUAL;
}

std::wstring Widen(const std::string& utf8);
std::wstring ExePath();

constexpr int IDI_APP = 1;
constexpr wchar_t kWindowClass[] = APP_ID L".Window";
constexpr wchar_t kOldWindowClass[] = OLD_ID L".Window";
constexpr UINT WM_APP_SHOW = WM_APP + 1;    // A second launch asks for the window.
constexpr UINT WM_APP_UPDATE = WM_APP + 2;  // lParam: UpdateResult*, owned by the receiver
