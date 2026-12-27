// One blocking window at a time. The completion handlers have static lifetime.
#include <shlwapi.h>
#ifdef __clang__
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Weverything"
#endif
#include "../../vendor/webview2/WebView2.h"
#ifdef __clang__
#pragma clang diagnostic pop
#endif

typedef ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler EnvHandler;
typedef ICoreWebView2CreateCoreWebView2ControllerCompletedHandler CtrlHandler;
typedef HRESULT(STDAPICALLTYPE *CreateEnvironment)(
    PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions *, EnvHandler *);
static struct {
  HWND hwnd;
  ICoreWebView2Controller *controller;
  wchar_t *source;
  bool html, pending;
  HRESULT status;
} win;

static void fit_view(void) {
  RECT bounds;
  if (win.controller && GetClientRect(win.hwnd, &bounds))
    win.controller->lpVtbl->put_Bounds(win.controller, bounds);
}
static LRESULT CALLBACK window_proc(HWND hwnd, UINT msg, WPARAM w, LPARAM l) {
  switch (msg) {
  case WM_SIZE:
    fit_view();
    break;
  case WM_SETFOCUS:
    if (win.controller)
      win.controller->lpVtbl->MoveFocus(
          win.controller, COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    break;
  case WM_MOVE:
    if (win.controller)
      win.controller->lpVtbl->NotifyParentWindowPositionChanged(win.controller);
    break;
  case WM_CLOSE:
    if (win.pending)
      return 0;
    if (win.controller)
      win.controller->lpVtbl->Close(win.controller);
    DestroyWindow(hwnd);
    return 0;
  case WM_DESTROY:
    win.hwnd = NULL;
    return 0;
  }
  return DefWindowProcW(hwnd, msg, w, l);
}
#define HANDLER(type, prefix, iid)                                             \
  static HRESULT STDMETHODCALLTYPE prefix##_query(type *self, REFIID id,       \
                                                  void **out) {                \
    if (!out)                                                                  \
      return E_POINTER;                                                        \
    *out = NULL;                                                               \
    if (!IsEqualIID(id, &IID_IUnknown) && !IsEqualIID(id, &iid))               \
      return E_NOINTERFACE;                                                    \
    *out = self;                                                               \
    self->lpVtbl->AddRef(self);                                                \
    return S_OK;                                                               \
  }                                                                            \
  static ULONG STDMETHODCALLTYPE prefix##_add(type *self) {                    \
    (void)self;                                                                \
    return 2;                                                                  \
  }                                                                            \
  static ULONG STDMETHODCALLTYPE prefix##_release(type *self) {                \
    (void)self;                                                                \
    return 1;                                                                  \
  }
HANDLER(CtrlHandler, ctrl,
        IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler)
HANDLER(EnvHandler, env,
        IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler)
typedef ICoreWebView2NavigationCompletedEventHandler NavHandler;
HANDLER(NavHandler, nav, IID_ICoreWebView2NavigationCompletedEventHandler)
typedef ICoreWebView2WebMessageReceivedEventHandler MessageHandler;
HANDLER(MessageHandler, msg, IID_ICoreWebView2WebMessageReceivedEventHandler)
// WebView2 percent-encodes UTF-8, while UrlCreateFromPathW can return Unicode.
static char *uri_bytes(const wchar_t *url) {
  char *s = utf8(url), *out = s;
  for (char *p = s; *p; p++) {
    if (*p == '%' && digit(p[1]) < 16 && digit(p[2]) < 16) {
      unsigned c = digit(p[1]) * 16 + digit(p[2]);
      if (!c) {
        free(s);
        return NULL;
      }
      *out++ = (char)c;
      p += 2;
    } else
      *out++ = *p;
  }
  *out = 0;
  return s;
}
static bool trusted_source(const wchar_t *url) {
  if (!url)
    return false;
  if (win.html)
    return !wcscmp(url, L"about:blank");
  if (wcsncmp(url, L"file:", 5))
    return false;
  char *a = uri_bytes(url), *b = uri_bytes(win.source);
  bool same = a && b && !strcmp(a, b);
  free(a);
  free(b);
  return same;
}
static void eval_script(ICoreWebView2 *view, char *script) {
  if (!script)
    return;
  wchar_t *js = wide(script);
  free(script);
  view->lpVtbl->ExecuteScript(view, js, NULL);
  free(js);
}
static HRESULT STDMETHODCALLTYPE
on_message(MessageHandler *self, ICoreWebView2 *view,
           ICoreWebView2WebMessageReceivedEventArgs *args) {
  (void)self;
  LPWSTR url = NULL, text = NULL;
  if (SUCCEEDED(args->lpVtbl->get_Source(args, &url)) && trusted_source(url) &&
      SUCCEEDED(args->lpVtbl->TryGetWebMessageAsString(args, &text)) && text) {
    char *s = utf8(text);
    eval_script(view, bridge_reply(s));
    free(s);
#ifdef MITQ_WEBVIEW_TEST
    if (bridge_done)
      PostMessageW(win.hwnd, WM_CLOSE, 0, 0);
#endif
  }
  CoTaskMemFree(text);
  CoTaskMemFree(url);
  return S_OK;
}
static ICoreWebView2WebMessageReceivedEventHandlerVtbl msg_table = {
    msg_query, msg_add, msg_release, on_message};
static MessageHandler msg_cb = {&msg_table};

#undef HANDLER
static HRESULT
    STDMETHODCALLTYPE loaded(NavHandler *self, ICoreWebView2 *view,
                             ICoreWebView2NavigationCompletedEventArgs *args) {
  (void)self;
  (void)view;
  BOOL success = FALSE;
  args->lpVtbl->get_IsSuccess(args, &success);
  if (!success) {
    COREWEBVIEW2_WEB_ERROR_STATUS error = 0;
    args->lpVtbl->get_WebErrorStatus(args, &error);
    fprintf(stderr, "WebView2: navigation failed (%d)\n", (int)error);
  }
  if (bridge_active()) {
    LPWSTR url = NULL;
    if (success && !injected &&
        SUCCEEDED(view->lpVtbl->get_Source(view, &url)) && trusted_source(url))
      eval_script(view, bridge_script());
    CoTaskMemFree(url);
    return S_OK;
  }
#ifdef MITQ_WEBVIEW_TEST
  LPWSTR title = NULL;
  view->lpVtbl->get_DocumentTitle(view, &title);
  if (title) {
    char *t = utf8(title);
    fprintf(stderr, "Loaded: %s\n", t);
    free(t);
    CoTaskMemFree(title);
  }
  PostMessageW(win.hwnd, WM_CLOSE, 0, 0);
#endif
  return S_OK;
}
static ICoreWebView2NavigationCompletedEventHandlerVtbl nav_table = {
    nav_query, nav_add, nav_release, loaded};
static NavHandler nav_cb = {&nav_table};
static void completed(HRESULT hr) {
  win.status = hr;
  win.pending = false;
  if (FAILED(hr))
    PostMessageW(win.hwnd, WM_CLOSE, 0, 0);
  else {
    ShowWindow(win.hwnd, SW_SHOW);
    UpdateWindow(win.hwnd);
  }
}
static HRESULT STDMETHODCALLTYPE got_controller(CtrlHandler *handler,
                                                HRESULT hr,
                                                ICoreWebView2Controller *c) {
  (void)handler;
  if (FAILED(hr) || !c) {
    completed(FAILED(hr) ? hr : E_FAIL);
    return S_OK;
  }
  c->lpVtbl->AddRef(c);
  win.controller = c;
  fit_view();
  ICoreWebView2 *view = NULL;
  hr = c->lpVtbl->get_CoreWebView2(c, &view);
  if (SUCCEEDED(hr) && view) {
    EventRegistrationToken token;
    view->lpVtbl->add_NavigationCompleted(view, &nav_cb, &token);
    if (bridge_active())
      view->lpVtbl->add_WebMessageReceived(view, &msg_cb, &token);
    c->lpVtbl->put_IsVisible(c, TRUE);
    hr = win.html ? view->lpVtbl->NavigateToString(view, win.source)
                  : view->lpVtbl->Navigate(view, win.source);
    view->lpVtbl->Release(view);
  } else
    hr = E_FAIL;
  completed(hr);
  return S_OK;
}
static ICoreWebView2CreateCoreWebView2ControllerCompletedHandlerVtbl
    ctrl_table = {ctrl_query, ctrl_add, ctrl_release, got_controller};
static CtrlHandler ctrl_cb = {&ctrl_table};
static HRESULT STDMETHODCALLTYPE got_env(EnvHandler *handler, HRESULT hr,
                                         ICoreWebView2Environment *env) {
  (void)handler;
  if (SUCCEEDED(hr) && env)
    hr = env->lpVtbl->CreateCoreWebView2Controller(env, win.hwnd, &ctrl_cb);
  else if (SUCCEEDED(hr))
    hr = E_FAIL;
  if (FAILED(hr))
    completed(hr);
  return S_OK;
}
static ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandlerVtbl
    env_table = {env_query, env_add, env_release, got_env};
static EnvHandler env_cb = {&env_table};
static HMODULE dll;
static CreateEnvironment get_loader(void) {
  if (!dll) {
    wchar_t path[32768];
    DWORD n = GetModuleFileNameW(NULL, path, 32768);
    if (!n || n > 32740)
      return NULL;
    wchar_t *slash = wcsrchr(path, L'\\');
    if (!slash)
      return NULL;
    wcscpy(slash + 1, L"WebView2Loader.dll");
    if (bundle_dir) {
      char *local = join_path(bundle_dir, "WebView2Loader.dll");
      wchar_t *full = wide(local);
      free(local);
      if (wcslen(full) >= 32768) { free(full); return NULL; }
      wcscpy(path, full);
      free(full);
    }
    dll = LoadLibraryExW(path, NULL,
                         LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR |
                             LOAD_LIBRARY_SEARCH_SYSTEM32);
  }
  return dll ? (CreateEnvironment)(void *)GetProcAddress(
                   dll, "CreateCoreWebView2EnvironmentWithOptions")
             : NULL;
}
static wchar_t *file_url(const char *file) {
  wchar_t *path = wide(file), *full = alloc(32768 * sizeof(wchar_t));
  DWORD n = GetFullPathNameW(path, 32768, full, NULL);
  free(path);
  DWORD len = 32768;
  wchar_t *url = alloc(len * sizeof(wchar_t));
  if (!n || n >= 32768 || FAILED(UrlCreateFromPathW(full, url, &len, 0))) {
    free(url);
    url = NULL;
  }
  free(full);
  return url;
}
static int native_window(const char *mode, const char *title,
                         const char *content, int width, int height) {
  CreateEnvironment create = get_loader();
  if (!create) {
    fputs("WebView2Loader.dll должен находиться рядом с mitq.exe\n", stderr);
    return 1;
  }
  if (FAILED(CoInitializeEx(NULL, COINIT_APARTMENTTHREADED)))
    return 1;
  memset(&win, 0, sizeof win);
  win.status = E_FAIL;
  win.html = !strcmp(mode, "html");
  win.source = !strcmp(mode, "file") ? file_url(content) : wide(content);
  HINSTANCE instance = GetModuleHandleW(NULL);
  WNDCLASSW wc = {.hInstance = instance,
                  .lpszClassName = L"MITQ.WebView",
                  .lpfnWndProc = window_proc,
                  .hCursor = LoadCursorW(NULL, MAKEINTRESOURCEW(32512))};
  if (!RegisterClassW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS)
    goto cleanup;
  if (!win.source)
    goto cleanup;
  RECT rect = {0, 0, width, height};
  DWORD style = WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN;
  AdjustWindowRect(&rect, style, FALSE);
  wchar_t *caption = wide(title);
  win.hwnd =
      CreateWindowExW(0, wc.lpszClassName, caption, style, CW_USEDEFAULT,
                      CW_USEDEFAULT, rect.right - rect.left,
                      rect.bottom - rect.top, NULL, NULL, instance, NULL);
  free(caption);
  if (!win.hwnd)
    goto cleanup;
  ShowWindow(win.hwnd, SW_SHOW);
  char *dir = join_path(home, "WebView2");
  wchar_t *profile = wide(dir);
  free(dir);
  win.pending = true;
  HRESULT hr = create(NULL, profile, NULL, &env_cb);
  free(profile);
  if (FAILED(hr))
    completed(hr);
  MSG msg;
  while (win.hwnd) {
    int ret = GetMessageW(&msg, NULL, 0, 0);
    if (ret <= 0) {
      win.status = E_ABORT;
      break;
    }
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
cleanup:
  if (win.hwnd)
    DestroyWindow(win.hwnd);
  if (win.controller)
    win.controller->lpVtbl->Release(win.controller);
  free(win.source);
  CoUninitialize();
  if (FAILED(win.status))
    fprintf(stderr, "WebView2 Runtime: HRESULT 0x%08lx\n",
            (unsigned long)win.status);
  return FAILED(win.status);
}


