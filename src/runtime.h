#ifdef __APPLE__
#define _DARWIN_C_SOURCE
#elif !defined(_WIN32)
#define _POSIX_C_SOURCE 200809L
#endif
#include <ctype.h>
#include <math.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#include <windows.h>

#include <shellapi.h>

#endif

static _Noreturn void fail(int line, const char *msg);
static void *alloc(size_t size);
#include "webview/scope.h"
static _Noreturn void fail(int line, const char *msg) {
  if (in_callback) {
    if (line)
      snprintf(callback_error, sizeof callback_error, "Строка %d. %s", line,
               msg);
    else
      snprintf(callback_error, sizeof callback_error, "%s", msg);
    longjmp(recovery, 1);
  }
  fprintf(stderr, "Строка %d. %s\n", line, msg);
  exit(1);
}
static void *alloc(size_t size) {
  void *p = calloc(1, size);
  if (!p) {
    fputs("Недостаточно памяти\n", stderr);
    exit(1);
  }
  return p;
}
typedef struct {
  size_t refs, len;
  bool temporary;
  char data[];
} Text;
typedef enum { UNSET, NUMBER, V_BOOL, STRING, ARRAY_VALUE, NIL, FUNCTION } Type;
typedef struct {
  Type type;
  double n;
  Text *str;
  struct Array *arr;
  struct Variable *fn; // Symbols live until the entire program exits.
} Value;
typedef struct Array {
  size_t refs, len, height;
  bool temporary;
  Value items[];
} Array;
static Value array(size_t len) {
  if (len > (SIZE_MAX - sizeof(Array)) / sizeof(Value))
    exit(1);
  Array *a = vm_alloc(sizeof(Array) + len * sizeof(Value));
  a->temporary = in_callback;
  a->refs = 1;
  a->len = len;
  a->height = 1;
  return (Value){.type = ARRAY_VALUE, .arr = a};
}
static Value number(double n) { return (Value){.type = NUMBER, .n = n}; }
static Value make_bool(bool b) { return (Value){.type = V_BOOL, .n = b}; }
static Value string(size_t len) {
  if (len > SIZE_MAX - sizeof(Text) - 1)
    exit(1);
  Text *t = vm_alloc(sizeof(Text) + len + 1);
  t->temporary = in_callback;
  t->refs = 1;
  t->len = len;
  return (Value){.type = STRING, .str = t};
}
static bool borrowed(Value v) {
  return in_callback &&
         ((v.str && !v.str->temporary) || (v.arr && !v.arr->temporary));
}
static Value retain(Value v) {
  if (borrowed(v))
    return v;
  if (v.arr)
    v.arr->refs++;
  if (v.str)
    v.str->refs++;
  return v;
}
static void drop(Value v) {
  if (borrowed(v))
    return;
  if (v.arr && !--v.arr->refs) {
    for (size_t i = 0; i < v.arr->len; i++)
      drop(v.arr->items[i]);
    vm_free(v.arr);
  }
  if (v.str && !--v.str->refs)
    vm_free(v.str);
}
static double numeric(Value v, int line) {
  if (v.type != NUMBER)
    fail(line, "Ожидалось число");
  return v.n;
}

enum {
  END = 256,
  NAME,
  LITERAL,
  EQ,
  NE,
  LE,
  GE,
  LOAD,
  STORE,
  PRINT,
  BRANCH,
  JUMP,
  LOOP,
  NEXT,
  NEG,
  OP_AND,
  OP_OR,
  OP_NOT,
  CHECK_BOOL,
  LOAD_CALLABLE,
  SKIP_SLOT,
  CALL_FN,
  RET,
  POP_VALUE,
  BUILD_ARRAY,
  GET_ITEM,
  SET_ITEM
};
static unsigned digit(char c) {
  if (c >= '0' && c <= '9')
    return c - '0';
  if (c >= 'a' && c <= 'f')
    return c - 'a' + 10;
  if (c >= 'A' && c <= 'F')
    return c - 'A' + 10;
  return 16;
}
#include "platform.h"
static char *bundle_dir;
typedef struct Variable {
  struct Variable *next;
  Value value;
  size_t id, arity;
#ifdef MITQ_NATIVE
  Value (*entry)(Value *, int);
#else
  size_t entry;
#endif
  struct Variable **params;
  char name[];
} Variable;
static Variable *vars;
static size_t names;
#ifdef MITQ_NATIVE
#define invoke(fn, frame, depth) ((fn)->entry(frame, depth))
#else
static Value execute(size_t pc, Value *locals, int calls);
#define invoke(fn, frame, depth) execute((fn)->entry, frame, depth)
#endif

static void update_height(Array *a, Value child, int at);
#ifndef MITQ_CONSOLE
#include "webview.h"
#endif

static bool webview_enabled;
static bool builtin(Variable *v) {
  if (webview_enabled &&
      (!strcmp(v->name, "webview.html") || !strcmp(v->name, "webview.file") ||
       !strcmp(v->name, "webview.url") || !strcmp(v->name, "webview.bind") ||
       !strcmp(v->name, "webview.emit")))
    return true;
  return !strcmp(v->name, "input") || !strcmp(v->name, "num") ||
         !strcmp(v->name, "len") || !strcmp(v->name, "append");
}
static Variable *new_symbol(const char *start, size_t length) {
  Variable *v = alloc(sizeof *v + length + 1);
  memcpy(v->name, start, length);
  v->id = names++;
  v->next = vars;
  vars = v;
  return v;
}
static Value binary(int op, Value a, Value b, int at) {
  if (op == EQ || op == NE) {
    bool same = a.type == b.type;
    if (same && a.fn)
      same = a.fn == b.fn;
    else if (same && a.arr)
      same = a.arr == b.arr;
    else if (same && a.str)
      same = a.str->len == b.str->len &&
             !memcmp(a.str->data, b.str->data, a.str->len);
    else if (same)
      same = a.n == b.n;
    return make_bool(op == EQ ? same : !same);
  }
  if (op == '+' && a.str && b.str) {
    size_t n = a.str->len, m = b.str->len;
    if (m > SIZE_MAX - n)
      fail(at, "Строка слишком длинная");
    Value v = string(n + m);
    memcpy(v.str->data, a.str->data, n);
    memcpy(v.str->data + n, b.str->data, m);
    return v;
  }
  double x = numeric(a, at), y = numeric(b, at);
  switch (op) {
  case '+':
    return number(x + y);
  case '-':
    return number(x - y);
  case '*':
    return number(x * y);
  case '/':
    if (!y)
      fail(at, "Деление на ноль");
    return number(x / y);
  case '<':
    return make_bool(x < y);
  case '>':
    return make_bool(x > y);
  case LE:
    return make_bool(x <= y);
  case GE:
    return make_bool(x >= y);
  default:
    abort();
  }
}
static void display(Value v) {
  if (v.fn) {
    printf("<fn %s>", v.fn->name);
    return;
  }
  if (v.type == NIL) {
    fputs("nil", stdout);
    return;
  }
  if (v.arr) {
    putchar('[');
    for (size_t k = 0; k < v.arr->len; k++) {
      if (k)
        fputs(", ", stdout);
      display(v.arr->items[k]);
    }
    putchar(']');
    return;
  }
  if (v.str) {
    fwrite(v.str->data, 1, v.str->len, stdout);
    return;
  }
  if (v.type == V_BOOL) {
    fputs(v.n ? "true" : "false", stdout);
    return;
  }
  if (!isfinite(v.n)) {
    fputs(isnan(v.n) ? "NaN" : v.n < 0 ? "-Inf" : "+Inf", stdout);
    return;
  }
  // Choose the shortest round-trip precision, switching to exponent form at
  // 1e6.
  char buf[64];
  for (int digits = 1; digits <= 17; digits++) {
    snprintf(buf, sizeof buf, "%.*g", digits, v.n);
    if (strtod(buf, NULL) == v.n) {
      if (fabs(v.n) >= 1e6)
        snprintf(buf, sizeof buf, "%.*e", digits - 1, v.n);
      else if (fabs(v.n) >= 1 && strchr(buf, 'e'))
        snprintf(buf, sizeof buf, "%.0f", v.n);
      break;
    }
  }
  fputs(buf, stdout);
}

static Value read_input(int at) {
  size_t len = 0, cap = 128;
  char *buf = alloc(cap);
  fflush(stdout);
#ifdef _WIN32
  HANDLE h = GetStdHandle(STD_INPUT_HANDLE);
  DWORD mode;
  if (GetConsoleMode(h, &mode)) {
    wchar_t *wide = alloc(cap * sizeof(wchar_t));
    for (;;) {
      DWORD got;
      if (!ReadConsoleW(h, wide + len, (DWORD)(cap - len), &got, NULL))
        fail(at, "Ошибка ввода");
      len += got;
      if (!got || wide[len - 1] == '\n')
        break;
      if (len == cap) {
        cap *= 2;
        wide = realloc(wide, cap * sizeof(wchar_t));
        if (!wide)
          fail(at, "Недостаточно памяти");
      }
    }
    while (len && (wide[len - 1] == '\n' || wide[len - 1] == '\r'))
      len--;
    int bytes =
        WideCharToMultiByte(CP_UTF8, 0, wide, (int)len, NULL, 0, NULL, NULL);
    Value v = string(bytes);
    if (bytes)
      WideCharToMultiByte(CP_UTF8, 0, wide, (int)len, v.str->data, bytes, NULL,
                          NULL);
    free(wide);
    free(buf);
    return v;
  }
#endif
  int c;
  while ((c = getchar()) != EOF && c != '\n') {
    if (len == cap) {
      cap *= 2;
      buf = realloc(buf, cap);
      if (!buf)
        fail(at, "Недостаточно памяти");
    }
    buf[len++] = (char)c;
  }
  if (ferror(stdin))
    fail(at, "Ошибка ввода");
  if (len && buf[len - 1] == '\r')
    len--;
  Value result = string(len);
  memcpy(result.str->data, buf, len);
  free(buf);
  return result;
}
static void update_height(Array *a, Value child, int at) {
  if (child.arr && child.arr->height >= a->height)
    a->height = child.arr->height + 1;
  if (a->height > 256)
    fail(at, "Слишком глубокий массив");
}
static size_t index_of(Value v, Value key, int at) {
  if (!v.arr)
    fail(at, "Ожидался массив");
  double n = numeric(key, at);
  if (!(n >= 0 && n < v.arr->len) || n != (size_t)n)
    fail(at, "Индекс вне границ массива");
  return (size_t)n;
}
// Copy shared nodes before mutation. An assignment can safely refer to its old
// value.
static void set_item(Value *slot, Value *keys, size_t count, Value val,
                     int at) {
  if (!count) {
    drop(*slot);
    *slot = val;
    return;
  }
  size_t k = index_of(*slot, *keys, at);
  Array *a = slot->arr;
  if (a->refs > 1 || borrowed(*slot)) {
    Value copy = array(a->len);
    for (size_t j = 0; j < a->len; j++)
      copy.arr->items[j] = retain(a->items[j]);
    drop(*slot);
    *slot = copy;
    a = copy.arr;
  }
  set_item(&a->items[k], keys + 1, count - 1, val, at);
  a->height = 1;
  for (size_t j = 0; j < a->len; j++)
    update_height(a, a->items[j], at);
}
static Value builtin_call(Variable *fn, Value *args, size_t count, int at) {
  const char *name = fn->name;
#ifndef MITQ_CONSOLE
  if (!strncmp(name, "webview.", 8))
    return window_call(name + 8, args, count, at);
#endif
  if (!strcmp(name, "input")) {
    if (in_callback)
      fail(at, "input недоступен в обработчике");
    if (count > 1)
      fail(at, "input принимает не более одного аргумента");
    if (count)
      display(args[0]);
    return read_input(at);
  }
  if (count != (size_t)(!strcmp(name, "append") ? 2 : 1))
    fail(at, "Неверное число аргументов");
  Value a = args[0];
  if (!strcmp(name, "num")) {
    if (a.type == NUMBER)
      return a;
    if (!a.str)
      fail(at, "num ожидает строку или число");
    char *end;
    double n = strtod(a.str->data, &end);
    if (end == a.str->data || !isfinite(n))
      fail(at, "Некорректное число");
    while (isspace((unsigned char)*end))
      end++;
    if (end != a.str->data + a.str->len)
      fail(at, "Некорректное число");
    return number(n);
  }
  if (!a.arr)
    fail(at, "Ожидался массив");
  if (!strcmp(name, "len"))
    return number((double)a.arr->len);
  Value copy = array(a.arr->len + 1);
  copy.arr->height = a.arr->height;
  for (size_t j = 0; j < a.arr->len; j++)
    copy.arr->items[j] = retain(a.arr->items[j]);
  copy.arr->items[a.arr->len] = retain(args[1]);
  update_height(copy.arr, args[1], at);
  return copy;
}
static Value load_var(Variable *v, Value *locals, int at, bool calling) {
  Value x = locals && locals[v->id].type ? locals[v->id] : v->value;
  if (!x.type && (v->entry || builtin(v)))
    return (Value){.type = FUNCTION, .fn = v};
  if (!x.type && calling)
    fail(at, "Неизвестная функция");
  if (!x.type) {
    if (in_callback)
      fail(at, "Неизвестная переменная");
    fprintf(stderr, "Строка %d. Неизвестная переменная %s\n", at, v->name);
    exit(1);
  }
  return retain(x);
}
static void check_bool(Value v, int at) {
  if (v.type != V_BOOL)
    fail(at, "Ожидалось true или false");
}

static Value call_value(Variable *fn, Value *args, size_t count, int at,
                        int calls) {
  if (!fn)
    fail(at, "Значение нельзя вызвать как функцию");

  Value out;
  if (builtin(fn)) {
    out = builtin_call(fn, args, count, at);
    for (size_t j = 0; j < count; j++)
      drop(args[j]);
  } else {
    if (!fn->entry)
      fail(at, "Неизвестная функция");
    if (fn->arity != count)
      fail(at, "Неверное число аргументов");
    if (calls >= 128)
      fail(at, "Превышена глубина вызовов");
    Value *frame = vm_alloc(names * sizeof(Value));
    for (size_t j = 0; j < count; j++)
      frame[fn->params[j]->id] = args[j];
    out = invoke(fn, frame, calls + 1);
    for (size_t j = 0; j < names; j++)
      drop(frame[j]);
    vm_free(frame);
  }
  return out;
}
#ifdef _WIN32
static UINT original;
static void restore(void) { SetConsoleOutputCP(original); }
#endif
static void setup_console(void) {
#ifdef _WIN32
  original = GetConsoleOutputCP();
  if (original && SetConsoleOutputCP(CP_UTF8))
    atexit(restore);
  _setmode(_fileno(stdout), _O_BINARY);
  _setmode(_fileno(stderr), _O_BINARY);
#endif
}
