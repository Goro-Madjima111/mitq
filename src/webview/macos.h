// Cocoa and WKWebView via the Objective-C runtime's C ABI (64-bit macOS).
#include <dlfcn.h>
typedef void *Object;
typedef struct {
  double x, y, w, h;
} Frame;
static void *(*get_class)(const char *);
static void *(*get_sel)(const char *);
static void *send_msg;
#define SEND(ret, types) ((ret(*) types)send_msg)
#define OBJ(receiver, method)                                                  \
  SEND(Object, (Object, void *))(receiver, get_sel(method))
#define ACTION(receiver, method)                                               \
  SEND(void, (Object, void *))(receiver, get_sel(method))
#define ARG(receiver, method, val)                                             \
  SEND(Object, (Object, void *, Object))(receiver, get_sel(method), val)
#define SET(receiver, method, val)                                             \
  SEND(void, (Object, void *, Object))(receiver, get_sel(method), val)
#define FLAG(receiver, method, val)                                            \
  SEND(void, (Object, void *, signed char))(receiver, get_sel(method), val)
static Object ns_string(const char *s) {
  return SEND(Object, (Object, void *, const char *))(
      get_class("NSString"), get_sel("stringWithUTF8String:"), s);
}
static Object current_view, expected_url;
static bool mac_trusted(void) {
  Object url = OBJ(current_view, "URL");
  return url && SEND(signed char, (Object, void *, Object))(
                    OBJ(url, "absoluteString"), get_sel("isEqualToString:"),
                    expected_url);
}
static void mac_eval(char *js) {
  if (!js)
    return;
  SEND(void, (Object, void *, Object, Object))(
      current_view, get_sel("evaluateJavaScript:completionHandler:"),
      ns_string(js), NULL);
  free(js);
}
static void mac_message(Object self, void *selector, Object manager,
                        Object message) {
  (void)self;
  (void)selector;
  (void)manager;
  if (!current_view || OBJ(message, "webView") != current_view ||
      !mac_trusted())
    return;
  Object frame = OBJ(message, "frameInfo");
  if (!SEND(signed char, (Object, void *))(frame, get_sel("isMainFrame")))
    return;
  Object body = OBJ(message, "body");
  if (!SEND(signed char, (Object, void *, Object))(
          body, get_sel("isKindOfClass:"), get_class("NSString")))
    return;
  const char *s =
      SEND(const char *, (Object, void *))(body, get_sel("UTF8String"));
  mac_eval(bridge_reply(s));
}
static Object make_handler(void *objc) {
  static Object cls;
  if (!cls) {
    Object (*create)(Object, const char *, size_t) = (Object (*)(
        Object, const char *, size_t))dlsym(objc, "objc_allocateClassPair");
    signed char (*add)(Object, void *, void (*)(void), const char *) =
        (signed char (*)(Object, void *, void (*)(void), const char *))dlsym(
            objc, "class_addMethod");
    void (*reg)(Object) =
        (void (*)(Object))dlsym(objc, "objc_registerClassPair");
    if (!create || !add || !reg)
      return NULL;
    Object c = create(get_class("NSObject"), "MITQWebHandler", 0);
    if (!c || !add(c, get_sel("userContentController:didReceiveScriptMessage:"),
                   (void (*)(void))mac_message, "v@:@@"))
      return NULL;
    reg(c);
    cls = c;
  }
  return OBJ(cls, "new");
}

static int native_window(const char *mode, const char *title,
                         const char *content, int width, int height) {
  static void *objc, *kit, *web;
  if (!objc)
    objc = dlopen("/usr/lib/libobjc.A.dylib", RTLD_NOW);
  if (!kit)
    kit =
        dlopen("/System/Library/Frameworks/AppKit.framework/AppKit", RTLD_NOW);
  if (!web)
    web =
        dlopen("/System/Library/Frameworks/WebKit.framework/WebKit", RTLD_NOW);
  if (!objc || !kit || !web)
    return 1;
  get_class = (void *(*)(const char *))dlsym(objc, "objc_getClass");
  get_sel = (void *(*)(const char *))dlsym(objc, "sel_registerName");
  send_msg = dlsym(objc, "objc_msgSend");
  if (!send_msg || !get_sel || !get_class)
    return 1;
  Object pool = OBJ(get_class("NSAutoreleasePool"), "new");
  Object app = OBJ(get_class("NSApplication"), "sharedApplication");
  static int started;
  if (!started) {
    SEND(signed char,
         (Object, void *, long))(app, get_sel("setActivationPolicy:"), 0);
    ACTION(app, "finishLaunching");
    started = 1;
  }
  Frame bounds = {0, 0, width, height};
  Object window = SEND(Object, (Object, void *, Frame, unsigned long,
                                unsigned long, signed char))(
      OBJ(get_class("NSWindow"), "alloc"),
      get_sel("initWithContentRect:styleMask:backing:defer:"), bounds, 15, 2,
      0);
  FLAG(window, "setReleasedWhenClosed:", 0);
  Object config = OBJ(get_class("WKWebViewConfiguration"), "new");
  Object manager = OBJ(config, "userContentController");
  if (bridge_active()) {
    Object handler = make_handler(objc);
    if (!handler) {
      ACTION(config, "release");
      ACTION(window, "release");
      ACTION(pool, "drain");
      return 1;
    }
    SEND(void, (Object, void *, Object, Object))(
        manager, get_sel("addScriptMessageHandler:name:"), handler,
        ns_string("mitq"));
    ACTION(handler, "release");
  }
  Object view = SEND(Object, (Object, void *, Frame, Object))(
      OBJ(get_class("WKWebView"), "alloc"),
      get_sel("initWithFrame:configuration:"), bounds, config);
  ACTION(config, "release");
  current_view = view;
  expected_url = ns_string("about:blank");
  int rc = 1;
  if (!window || !view)
    goto cleanup;
  SET(window, "setContentView:", view);
  SET(window, "setTitle:", ns_string(title));
  Object src = ns_string(content), nav = NULL;
  if (!src)
    goto cleanup;
  if (!strcmp(mode, "html"))
    nav = SEND(Object, (Object, void *, Object, Object))(
        view, get_sel("loadHTMLString:baseURL:"), src, NULL);
  else if (!strcmp(mode, "file")) {
    Object url = ARG(get_class("NSURL"), "fileURLWithPath:", src);
    expected_url = OBJ(url, "absoluteString");
    nav = SEND(Object, (Object, void *, Object, Object))(
        view, get_sel("loadFileURL:allowingReadAccessToURL:"), url,
        OBJ(url, "URLByDeletingLastPathComponent"));
  } else {
    Object url = ARG(get_class("NSURL"), "URLWithString:", src);
    if (url)
      nav = ARG(view, "loadRequest:",
                ARG(get_class("NSURLRequest"), "requestWithURL:", url));
  }
  if (!nav)
    goto cleanup;
  ACTION(window, "center");
  SET(window, "makeKeyAndOrderFront:", NULL);
  FLAG(app, "activateIgnoringOtherApps:", 1);
  Object modeName = ns_string("kCFRunLoopDefaultMode");
  while (
      SEND(signed char, (Object, void *))(window, get_sel("isVisible")) ||
      SEND(signed char, (Object, void *))(window, get_sel("isMiniaturized")) ||
      SEND(signed char, (Object, void *))(app, get_sel("isHidden"))) {
    Object cycle = OBJ(get_class("NSAutoreleasePool"), "new");
    Object until = SEND(Object, (Object, void *, double))(
        get_class("NSDate"), get_sel("dateWithTimeIntervalSinceNow:"), 0.1);
    Object event = SEND(
        Object, (Object, void *, unsigned long, Object, Object, signed char))(
        app, get_sel("nextEventMatchingMask:untilDate:inMode:dequeue:"), ~0UL,
        until, modeName, 1);
    if (event)
      SET(app, "sendEvent:", event);
    ACTION(app, "updateWindows");
    if (bridge_active() && !injected &&
        !SEND(signed char, (Object, void *))(view, get_sel("isLoading")) &&
        mac_trusted())
      mac_eval(bridge_script());
#ifdef MITQ_WEBVIEW_TEST
    Object text = OBJ(view, "title");
    if (bridge_done)
      ACTION(window, "close");
    if (!bridge_active() && text &&
        !SEND(signed char, (Object, void *))(view, get_sel("isLoading"))) {
      const char *value =
          SEND(const char *, (Object, void *))(text, get_sel("UTF8String"));
      if (value && *value) {
        fprintf(stderr, "Loaded: %s\n", value);
        ACTION(window, "close");
      }
    }
#endif
    ACTION(cycle, "drain");
  }
  rc = 0;
cleanup:
  current_view = NULL;
  if (bridge_active() && view)
    SET(manager, "removeScriptMessageHandlerForName:", ns_string("mitq"));
  ACTION(view, "stopLoading");
  ACTION(view, "release");
  ACTION(window, "release");
  ACTION(pool, "drain");
  return rc;
}
#undef SEND
#undef OBJ
#undef ACTION
#undef ARG
#undef SET
#undef FLAG
