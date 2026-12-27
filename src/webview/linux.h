// GTK 3 and WebKitGTK are optional for console-only installations.
#include <dlfcn.h>
static void *gtk_lib, *webkit_lib;
static void stop_gtk(void *widget, void *data) {
  (void)widget;
  (void)data;
  void (*quit)(void) = (void (*)(void))dlsym(gtk_lib, "gtk_main_quit");
  if (quit)
    quit();
}
#ifdef MITQ_WEBVIEW_TEST
static void test_title(void *view, void *property, void *window) {
  (void)property;
  const char *(*title)(void *) =
      (const char *(*)(void *))dlsym(webkit_lib, "webkit_web_view_get_title");
  void (*close_window)(void *) =
      (void (*)(void *))dlsym(gtk_lib, "gtk_widget_destroy");
  if (title && close_window && title(view) && *title(view)) {
    fprintf(stderr, "Loaded: %s\n", title(view));
    close_window(window);
  }
}
#endif
#define LOAD_API(lib, type, symbol, params)                                    \
  type(*symbol) params = (type(*) params)dlsym(lib, #symbol);                  \
  if (!symbol) {                                                               \
    fprintf(stderr, "MITQ: %s\n", dlerror());                                  \
    return 1;                                                                  \
  }
// The content manager belongs only to this window.
typedef struct {
  void *window, *view;
  const char *expected;
} BridgeContext;
static void linux_eval(void *view, char *js) {
  if (!js)
    return;
  void (*run)(void *, const char *, void *, void *, void *) =
      (void (*)(void *, const char *, void *, void *, void *))dlsym(
          webkit_lib, "webkit_web_view_run_javascript");
  if (run)
    run(view, js, NULL, NULL, NULL);
  free(js);
}
static bool linux_trusted(BridgeContext *ctx) {
  const char *(*uri)(void *) =
      (const char *(*)(void *))dlsym(webkit_lib, "webkit_web_view_get_uri");
  const char *url = uri ? uri(ctx->view) : NULL;
  return url && !strcmp(ctx->expected, url);
}
static void page_loaded(void *view, int state, void *data) {
  if (state == 3 && !injected && linux_trusted(data))
    linux_eval(view, bridge_script());
}
#define LOAD_CALLBACK_API(lib, type, symbol, params)                           \
  type(*symbol) params = (type(*) params)dlsym(lib, #symbol);                  \
  if (!symbol) {                                                               \
    fprintf(stderr, "MITQ: %s\n", dlerror());                                  \
    return;                                                                    \
  }
static void linux_message(void *mgr, void *result, void *data) {
  (void)mgr;
  BridgeContext *ctx = data;
  if (!linux_trusted(ctx))
    return;
  LOAD_CALLBACK_API(webkit_lib, void *, webkit_javascript_result_get_js_value,
                    (void *))
  LOAD_CALLBACK_API(webkit_lib, int, jsc_value_is_string, (void *))
  LOAD_CALLBACK_API(webkit_lib, char *, jsc_value_to_string, (void *))
  LOAD_CALLBACK_API(gtk_lib, void, g_free, (void *))
  void *value = webkit_javascript_result_get_js_value(result);
  if (!jsc_value_is_string(value))
    return;
  char *s = jsc_value_to_string(value);
  linux_eval(ctx->view, bridge_reply(s));
  g_free(s);
#ifdef MITQ_WEBVIEW_TEST
  if (bridge_done) {
    void (*destroy)(void *) =
        (void (*)(void *))dlsym(gtk_lib, "gtk_widget_destroy");
    if (destroy)
      destroy(ctx->window);
  }
#endif
  return;
}

static int native_window(const char *mode, const char *title,
                         const char *content, int width, int height) {
  if (!gtk_lib)
    gtk_lib = dlopen("libgtk-3.so.0", RTLD_NOW | RTLD_LOCAL);
  if (!webkit_lib)
    webkit_lib = dlopen("libwebkit2gtk-4.1.so.0", RTLD_NOW | RTLD_LOCAL);
  if (!webkit_lib)
    webkit_lib = dlopen("libwebkit2gtk-4.0.so.37", RTLD_NOW | RTLD_LOCAL);
  if (!gtk_lib || !webkit_lib) {
    fputs("MITQ: GTK 3 and WebKitGTK 4.1 or 4.0 required\n", stderr);
    return 1;
  }
  LOAD_API(gtk_lib, int, gtk_init_check, (int *, char ***))
  LOAD_API(gtk_lib, void *, gtk_window_new, (int))
  LOAD_API(gtk_lib, void, gtk_window_set_title, (void *, const char *))
  LOAD_API(gtk_lib, void, gtk_window_set_default_size, (void *, int, int))
  LOAD_API(gtk_lib, void, gtk_container_add, (void *, void *))
  LOAD_API(gtk_lib, void, gtk_widget_show_all, (void *))
  LOAD_API(gtk_lib, void, gtk_main, (void))
  LOAD_API(gtk_lib, unsigned long, g_signal_connect_data,
           (void *, const char *, void (*)(void), void *,
            void (*)(void *, void *), int))
  LOAD_API(gtk_lib, char *, g_canonicalize_filename,
           (const char *, const char *))
  LOAD_API(gtk_lib, char *, g_filename_to_uri,
           (const char *, const char *, void **))
  LOAD_API(gtk_lib, void, g_free, (void *))
  LOAD_API(webkit_lib, void *, webkit_web_view_new, (void))
  LOAD_API(webkit_lib, void, webkit_web_view_load_html,
           (void *, const char *, const char *))
  LOAD_API(webkit_lib, void, webkit_web_view_load_uri, (void *, const char *))
  if (!gtk_init_check(NULL, NULL)) {
    fputs("MITQ: GTK requires a graphical session\n", stderr);
    return 1;
  }
  char *uri = NULL;
  if (!strcmp(mode, "file")) {
    char *abs = g_canonicalize_filename(content, NULL);
    uri = g_filename_to_uri(abs, NULL, NULL);
    g_free(abs);
    if (!uri)
      return 1;
  }
  void *window = gtk_window_new(0), *view = webkit_web_view_new();
  if (!window || !view) {
    g_free(uri);
    return 1;
  }
  BridgeContext ctx = {window, view, uri ? uri : "about:blank"};
  if (bridge_active()) {
    LOAD_API(webkit_lib, void *, webkit_web_view_get_user_content_manager,
             (void *))
    LOAD_API(webkit_lib, int,
             webkit_user_content_manager_register_script_message_handler,
             (void *, const char *))
    void *mgr = webkit_web_view_get_user_content_manager(view);
    g_signal_connect_data(mgr, "script-message-received::mitq",
                          (void (*)(void))linux_message, &ctx, NULL, 0);
    if (!webkit_user_content_manager_register_script_message_handler(mgr,
                                                                     "mitq"))
      return 1;
    g_signal_connect_data(view, "load-changed", (void (*)(void))page_loaded,
                          &ctx, NULL, 0);
  }
  gtk_window_set_title(window, title);
  gtk_window_set_default_size(window, width, height);
  gtk_container_add(window, view);
  g_signal_connect_data(window, "destroy", (void (*)(void))stop_gtk, NULL, NULL,
                        0);
#ifdef MITQ_WEBVIEW_TEST
  if (!bridge_active())
    g_signal_connect_data(view, "notify::title", (void (*)(void))test_title,
                          window, NULL, 0);
#endif
  if (!strcmp(mode, "html"))
    webkit_web_view_load_html(view, content, NULL);
  else
    webkit_web_view_load_uri(view, uri ? uri : content);
  gtk_widget_show_all(window);
  gtk_main();
  g_free(uri);
  return 0;
}
#undef LOAD_API

#undef LOAD_CALLBACK_API
