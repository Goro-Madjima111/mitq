#include "webview/bridge.h"
#if defined(_WIN32)
#include "webview/windows.h"
#elif defined(__APPLE__)
#include "webview/macos.h"
#else
#include "webview/linux.h"
#endif
static const char *script_dir = ".";
static const char *window_string(Value v, int at) {
  if (!v.str || memchr(v.str->data, 0, v.str->len))
    fail(at, "Ожидалась строка без нулевых байтов");
  return v.str->data;
}
static int dimension(Value v, int at) {
  double n = numeric(v, at);
  if (!(n >= 200 && n <= 16384) || n != (int)n)
    fail(at, "Размер окна должен быть целым от 200 до 16384");
  return (int)n;
}
static Value window_call(const char *mode, Value *args, size_t n, int at) {
  if (!strcmp(mode, "bind") || !strcmp(mode, "emit"))
    return bridge_api(mode, args, n, at);
  if (in_callback)
    fail(at, "Вложенные окна не поддерживаются");
  if (n != 2 && n != 4)
    fail(at, "webview: укажите заголовок, содержимое и при необходимости "
             "ширину и высоту");
  const char *title = window_string(args[0], at),
             *content = window_string(args[1], at);
  int width = n == 4 ? dimension(args[2], at) : 900,
      height = n == 4 ? dimension(args[3], at) : 640;
  char *file = NULL;
  if (!strcmp(mode, "url") && strncmp(content, "https://", 8) &&
      strncmp(content, "http://", 7))
    fail(at, "webview.url ожидает адрес http:// или https://");
  if (!strcmp(mode, "file")) {
    if (content[0] != '/' && content[0] != '\\' &&
        !(content[0] && content[1] == ':'))
      content = file = join_path(script_dir, content);
    FILE *check = open_path(content, "rb");
    if (!check)
      fail(at, "HTML-файл не найден");
    fclose(check);
  }
  fflush(stdout);
  bridge_begin(strcmp(mode, "url") != 0);
  int rc = native_window(mode, title, content, width, height);
  bridge_end();
  free(file);
  if (rc)
    fail(at, "Не удалось открыть окно WebView");
  return (Value){.type = NIL};
}
