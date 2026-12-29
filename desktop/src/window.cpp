#include "window.h"

#include <ole2.h>
#include <WebView2.h>
#include <WebView2EnvironmentOptions.h>
#include <dwmapi.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <wrl.h>

#include <algorithm>
#include <fstream>
#include <string>

#include "install.h"
#include "json.h"
#include "log.h"
#include "updater.h"
#include "util.h"

using Microsoft::WRL::Callback;

namespace {

// Never looked up: every request is answered from the exe. Saved files belong to this
// address, so changing it would make them disappear.
constexpr wchar_t kOrigin[] = L"https://app.docshift.invalid";

struct WebFile {
    const wchar_t* path;
    WORD id;
};
constexpr WebFile kFiles[] = {
#include "web_files.inc"
};

const wchar_t* TypeOf(const std::wstring& path) {
    const auto ends = [&](const wchar_t* e) { return path.ends_with(e); };
    if (ends(L".html")) return L"text/html; charset=utf-8";
    if (ends(L".js")) return L"text/javascript; charset=utf-8";
    if (ends(L".css")) return L"text/css; charset=utf-8";
    if (ends(L".svg")) return L"image/svg+xml";
    if (ends(L".woff2")) return L"font/woff2";
    return L"text/plain; charset=utf-8";
}

struct FreeText {
    void operator()(wchar_t* p) const { CoTaskMemFree(p); }
};
using Text = std::unique_ptr<wchar_t, FreeText>;

bool IsOurs(const std::wstring& uri) { return uri.starts_with(std::wstring(kOrigin) + L"/"); }

class Window {
public:
    bool Create(HINSTANCE instance);

private:
    static LRESULT CALLBACK Proc(HWND h, UINT m, WPARAM w, LPARAM l);
    LRESULT Handle(UINT m, WPARAM w, LPARAM l);
    void StartWebView();
    bool TryAgain();
    void Ready(ICoreWebView2Controller* controller);
    void Serve(ICoreWebView2WebResourceRequestedEventArgs* args);
    void Message(const std::wstring& text);
    void SetDark(bool dark);
    void ShowUpdate(const UpdateResult& result);
    void Fail(const wchar_t* text);
    void LoadPlacement();
    void SavePlacement() const;

    HWND hwnd_ = nullptr;
    bool dark_ = false;
    bool busy_ = false;  // A check or download is running.
    int tries_ = 0;      // Failed starts of WebView2.
    UpdateResult update_;
    ComPtr<ICoreWebView2Environment> environment_;
    ComPtr<ICoreWebView2Controller> controller_;
    ComPtr<ICoreWebView2> view_;
};

bool Window::Create(HINSTANCE instance) {
    // The page reports its theme; the last one is used until it loads.
    DWORD light = 1, bytes = sizeof(light);
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme",
                 RRF_RT_REG_DWORD, nullptr, &light, &bytes);
    dark_ = !light;
    if (std::ifstream last(DataDir() / L"theme.dat"); last) dark_ = last.get() == 'd';
    WNDCLASSEXW wc{sizeof(wc)};
    wc.lpfnWndProc = Proc;
    wc.hInstance = instance;
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(IDI_APP));
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
    wc.lpszClassName = kWindowClass;
    if (!RegisterClassExW(&wc)) return false;
    const UINT dpi = GetDpiForSystem();
    if (!CreateWindowExW(0, kWindowClass, L"Toolfold", WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT,
                         MulDiv(1360, dpi, 96), MulDiv(880, dpi, 96), nullptr, nullptr, instance, this)) {
        return false;
    }
    SetDark(dark_);
    LoadPlacement();
    StartWebView();
    return true;
}

LRESULT CALLBACK Window::Proc(HWND h, UINT m, WPARAM w, LPARAM l) {
    if (m == WM_NCCREATE) {
        auto* self = static_cast<Window*>(reinterpret_cast<CREATESTRUCTW*>(l)->lpCreateParams);
        self->hwnd_ = h;
        SetWindowLongPtrW(h, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
    }
    auto* self = reinterpret_cast<Window*>(GetWindowLongPtrW(h, GWLP_USERDATA));
    return self ? self->Handle(m, w, l) : DefWindowProcW(h, m, w, l);
}

LRESULT Window::Handle(UINT m, WPARAM w, LPARAM l) {
    switch (m) {
        case WM_ERASEBKGND: {
            RECT r;
            GetClientRect(hwnd_, &r);
            SetDCBrushColor(reinterpret_cast<HDC>(w), dark_ ? RGB(10, 13, 21) : RGB(217, 226, 245));
            FillRect(reinterpret_cast<HDC>(w), &r, static_cast<HBRUSH>(GetStockObject(DC_BRUSH)));
            return 1;
        }
        case WM_SIZE:
            if (controller_) {
                RECT r;
                GetClientRect(hwnd_, &r);
                controller_->put_IsVisible(w != SIZE_MINIMIZED);
                if (w != SIZE_MINIMIZED) controller_->put_Bounds(r);
            }
            return 0;
        case WM_MOVE:
            if (controller_) controller_->NotifyParentWindowPositionChanged();
            return 0;
        case WM_SETFOCUS:
            if (controller_) controller_->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            return 0;
        case WM_DPICHANGED: {
            const RECT* r = reinterpret_cast<RECT*>(l);
            SetWindowPos(hwnd_, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top,
                         SWP_NOZORDER | SWP_NOACTIVATE);
            return 0;
        }
        case WM_GETMINMAXINFO: {
            const int dpi = static_cast<int>(GetDpiForWindow(hwnd_));
            reinterpret_cast<MINMAXINFO*>(l)->ptMinTrackSize = {MulDiv(420, dpi, 96), MulDiv(480, dpi, 96)};
            return 0;
        }
        case WM_TIMER:
            KillTimer(hwnd_, w);
            if (!controller_) StartWebView();
            return 0;
        case WM_APP_SHOW:
            if (IsIconic(hwnd_)) ShowWindow(hwnd_, SW_RESTORE);
            SetForegroundWindow(hwnd_);
            return 0;
        case WM_APP_UPDATE: {
            const std::unique_ptr<UpdateResult> result(reinterpret_cast<UpdateResult*>(l));
            if (result->kind != UpdateResult::Kind::Progress) busy_ = false;
            ShowUpdate(*result);
            return 0;
        }
        case WM_DESTROY:
            SavePlacement();
            if (controller_) controller_->Close();
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd_, m, w, l);
}

void Window::Fail(const wchar_t* text) {
    MessageBoxW(hwnd_, text, L"Toolfold", MB_OK | MB_ICONERROR);
    DestroyWindow(hwnd_);
}

void Window::StartWebView() {
    auto options = Microsoft::WRL::Make<CoreWebView2EnvironmentOptions>();
    options->put_AdditionalBrowserArguments(
        L"--disable-background-networking --disable-component-update --disable-features=msSmartScreenProtection");
    // Crash reports can hold parts of a file, so they stay on this PC.
    options->put_IsCustomCrashReportingEnabled(TRUE);
    const std::wstring folder = (DataDir() / L"WebView").wstring();
    const HRESULT hr = CreateCoreWebView2EnvironmentWithOptions(
        nullptr, folder.c_str(), options.Get(),
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [this](HRESULT result, ICoreWebView2Environment* environment) -> HRESULT {
                if (!Ok(result, L"WebView2 environment")) {
                    if (TryAgain()) return S_OK;
                    Fail(L"The window could not be created. Restart your PC and try again.");
                    return S_OK;
                }
                environment_ = environment;
                return environment->CreateCoreWebView2Controller(
                    hwnd_, Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                               [this](HRESULT created, ICoreWebView2Controller* controller) -> HRESULT {
                                   if (Ok(created, L"WebView2 controller")) Ready(controller);
                                   else if (created != E_ABORT && !TryAgain()) Fail(L"The window could not be created. Restart your PC and try again.");
                                   return S_OK;
                               }).Get());
            }).Get());
    if (!Ok(hr, L"Starting WebView2")) {
        Fail(L"Toolfold needs Microsoft Edge WebView2, which is missing on this PC. Search for \"WebView2 Runtime\" on "
             L"microsoft.com, install it, and open Toolfold again.");
    }
}

// Right after an update the previous copy's browser may still be closing.
bool Window::TryAgain() {
    if (++tries_ > 8) return false;
    SetTimer(hwnd_, 1, 750, nullptr);
    return true;
}

void Window::Ready(ICoreWebView2Controller* controller) {
    controller_ = controller;
    controller_->get_CoreWebView2(&view_);
    SetDark(dark_);
    RECT r;
    GetClientRect(hwnd_, &r);
    controller_->put_Bounds(r);

    ComPtr<ICoreWebView2Settings> settings;
    view_->get_Settings(&settings);
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_AreHostObjectsAllowed(FALSE);
    ComPtr<ICoreWebView2Settings4> more;
    if (SUCCEEDED(settings.As(&more))) {
        more->put_IsPasswordAutosaveEnabled(FALSE);
        more->put_IsGeneralAutofillEnabled(FALSE);
    }

    view_->AddWebResourceRequestedFilter(L"*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    view_->add_WebResourceRequested(
        Callback<ICoreWebView2WebResourceRequestedEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* args) -> HRESULT {
                Serve(args);
                return S_OK;
            }).Get(), nullptr);
    view_->add_NavigationStarting(
        Callback<ICoreWebView2NavigationStartingEventHandler>(
            [](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) -> HRESULT {
                wchar_t* raw = nullptr;
                args->get_Uri(&raw);
                const Text uri(raw);
                if (!raw || !IsOurs(raw)) args->put_Cancel(TRUE);
                return S_OK;
            }).Get(), nullptr);
    // Links the user clicks open in their own browser.
    view_->add_NewWindowRequested(
        Callback<ICoreWebView2NewWindowRequestedEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
                args->put_Handled(TRUE);
                wchar_t* raw = nullptr;
                BOOL clicked = FALSE;
                args->get_Uri(&raw);
                args->get_IsUserInitiated(&clicked);
                const Text uri(raw);
                const std::wstring to = raw ? raw : L"";
                if (clicked && !IsOurs(to) && (to.starts_with(L"https://") || to.starts_with(L"http://"))) {
                    ShellExecuteW(hwnd_, L"open", to.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
                }
                return S_OK;
            }).Get(), nullptr);
    view_->add_WebMessageReceived(
        Callback<ICoreWebView2WebMessageReceivedEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                wchar_t *source = nullptr, *raw = nullptr;
                args->get_Source(&source);
                const Text from(source);
                if (!source || !IsOurs(source)) return S_OK;
                if (SUCCEEDED(args->TryGetWebMessageAsString(&raw))) {
                    const Text text(raw);
                    Message(raw);
                }
                return S_OK;
            }).Get(), nullptr);
    view_->add_ProcessFailed(
        Callback<ICoreWebView2ProcessFailedEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2ProcessFailedEventArgs* args) -> HRESULT {
                COREWEBVIEW2_PROCESS_FAILED_KIND kind{};
                args->get_ProcessFailedKind(&kind);
                Log(L"Browser process failed: %d", static_cast<int>(kind));
                if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED) {
                    Fail(L"Toolfold stopped unexpectedly. Open it again to continue.");
                } else if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED) {
                    view_->Reload();
                }
                return S_OK;
            }).Get(), nullptr);
    view_->AddScriptToExecuteOnDocumentCreated(
        L"if(location.origin==='https://app.docshift.invalid')window.DOCSHIFT={version:'" APP_VERSION L"'}", nullptr);
    view_->Navigate((std::wstring(kOrigin) + L"/index.html").c_str());
    controller_->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
}

// Answers from the files inside the exe. Anything else is refused, so the page has no network.
void Window::Serve(ICoreWebView2WebResourceRequestedEventArgs* args) {
    ComPtr<ICoreWebView2WebResourceRequest> request;
    args->get_Request(&request);
    wchar_t* raw = nullptr;
    request->get_Uri(&raw);
    const Text owned(raw);
    std::wstring uri = raw ? raw : L"";
    if (uri.starts_with(L"data:") || uri.starts_with(L"blob:")) return;

    ComPtr<ICoreWebView2WebResourceResponse> response;
    if (IsOurs(uri)) {
        const std::wstring path = uri.substr(wcslen(kOrigin), uri.find_first_of(L"?#") - wcslen(kOrigin));
        const auto* file = std::find_if(std::begin(kFiles), std::end(kFiles), [&](const WebFile& f) { return path == f.path; });
        if (file != std::end(kFiles)) {
            HRSRC found = FindResourceW(nullptr, MAKEINTRESOURCEW(file->id), RT_RCDATA);
            HGLOBAL data = found ? LoadResource(nullptr, found) : nullptr;
            if (data) {
                ComPtr<IStream> stream;
                stream.Attach(SHCreateMemStream(static_cast<const BYTE*>(LockResource(data)), SizeofResource(nullptr, found)));
                environment_->CreateWebResourceResponse(
                    stream.Get(), 200, L"OK",
                    (std::wstring(L"Content-Type: ") + TypeOf(path) + L"\r\nCache-Control: no-store").c_str(), &response);
            }
        }
    }
    if (!response) environment_->CreateWebResourceResponse(nullptr, 404, L"Not Found", L"", &response);
    args->put_Response(response.Get());
}

void Window::SetDark(bool dark) {
    dark_ = dark;
    const BOOL on = dark;
    DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &on, sizeof(on));
    ComPtr<ICoreWebView2Controller2> controller;
    if (controller_ && SUCCEEDED(controller_.As(&controller))) {
        controller->put_DefaultBackgroundColor(dark ? COREWEBVIEW2_COLOR{255, 10, 13, 21} : COREWEBVIEW2_COLOR{255, 217, 226, 245});
    }
}

void Window::Message(const std::wstring& text) {
    if (text == L"theme:dark" || text == L"theme:light") {
        const bool dark = text == L"theme:dark";
        if (!RunningOldCopy()) DeleteOldVersion();  // The page works, so the previous version is not needed.
        SetDark(dark);
        std::ofstream(DataDir() / L"theme.dat", std::ios::trunc).put(dark ? 'd' : 'l');
    } else if (text == L"update:check" && !busy_) {
        busy_ = true;
        CheckForUpdate(hwnd_);
    } else if (text == L"update:install" && !busy_ && update_.kind == UpdateResult::Kind::Available) {
        busy_ = true;
        InstallUpdate(hwnd_, update_);
    } else if (text == L"update:restart" && update_.kind == UpdateResult::Kind::Installed) {
        if (StartUpdatedApp()) {
            DestroyWindow(hwnd_);
        } else {
            UpdateResult failed;
            failed.message = L"The new version is installed but could not be started. Close Toolfold and open it again.";
            ShowUpdate(failed);
        }
    } else if (text == L"update:cancel") {
        CancelUpdate();
    }
}

void Window::ShowUpdate(const UpdateResult& result) {
    const wchar_t* kind = L"failed";
    switch (result.kind) {
        case UpdateResult::Kind::UpToDate: kind = L"latest"; break;
        case UpdateResult::Kind::Available: kind = L"available"; break;
        case UpdateResult::Kind::Progress: kind = L"progress"; break;
        case UpdateResult::Kind::Installed: kind = L"installed"; break;
        case UpdateResult::Kind::Cancelled: kind = L"cancelled"; break;
        case UpdateResult::Kind::Failed: break;
    }
    // After a failed or stopped download the found version stays, so it can be tried again.
    if (result.kind == UpdateResult::Kind::UpToDate || result.kind == UpdateResult::Kind::Available ||
        result.kind == UpdateResult::Kind::Installed) {
        update_ = result;
    }
    if (!view_) return;
    view_->PostWebMessageAsJson((L"{\"update\":" + JsonQuote(kind) + L",\"version\":" + JsonQuote(result.version) +
                                 L",\"message\":" + JsonQuote(result.message) + L",\"notes\":" + JsonQuote(result.notes) +
                                 L",\"size\":" + std::to_wstring(result.size) + L",\"done\":" + std::to_wstring(result.done) + L"}").c_str());
}

void Window::LoadPlacement() {
    WINDOWPLACEMENT p{};
    std::ifstream file(DataDir() / L"window.dat", std::ios::binary);
    if (file.read(reinterpret_cast<char*>(&p), sizeof(p)) && p.length == sizeof(p) &&
        MonitorFromRect(&p.rcNormalPosition, MONITOR_DEFAULTTONULL)) {
        p.showCmd = p.showCmd == SW_SHOWMAXIMIZED ? SW_SHOWMAXIMIZED : SW_SHOWNORMAL;
        SetWindowPlacement(hwnd_, &p);
    } else {
        ShowWindow(hwnd_, SW_SHOWNORMAL);
    }
}

void Window::SavePlacement() const {
    WINDOWPLACEMENT p{sizeof(p)};
    if (GetWindowPlacement(hwnd_, &p)) {
        std::ofstream(DataDir() / L"window.dat", std::ios::binary).write(reinterpret_cast<const char*>(&p), sizeof(p));
    }
}

}  // namespace

int RunWindow(HINSTANCE instance) {
    Window window;
    if (!window.Create(instance)) return 1;
    MSG msg;
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return 0;
}
