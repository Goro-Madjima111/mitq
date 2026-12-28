// One bridge per blocking, local window. Only explicit exports are callable.
typedef struct {
  char name[65];
  Variable *fn;
} Binding;
static Binding bindings[128];
static size_t binding_count;
static char key[33];
static bool injected;
static size_t callback_budget;
#ifdef MITQ_WEBVIEW_TEST
static bool bridge_done;
#endif
static bool bridge_active(void) { return key[0] != 0; }
static void bridge_begin(bool local) {
  key[0] = 0;
  injected = false;
#ifdef MITQ_WEBVIEW_TEST
  bridge_done = false;
#endif
#ifdef MITQ_COMPILER_RUNTIME
  if (!guest_dispatch || !local)
#else
  if (!binding_count || !local)
#endif
    return;
  unsigned char bytes[16];
#ifdef _WIN32
  GUID g;
  if (FAILED(CoCreateGuid(&g)))
    fail(0, "WebView session error");
  memcpy(bytes, &g, sizeof bytes);
#else
  FILE *f = fopen("/dev/urandom", "rb");
  if (!f || fread(bytes, 1, sizeof bytes, f) != sizeof bytes)
    fail(0, "WebView session error");
  fclose(f);
#endif
  for (size_t i = 0; i < sizeof bytes; i++)
    sprintf(key + 2 * i, "%02x", bytes[i]);
}
static char *bridge_script(void) {
  static const char js[] =
#include "client.inc"
      ;
  injected = true;
  char *s = alloc(sizeof js + 64);
  sprintf(s, "%s('%s');", js, key);
  return s;
}
static Binding *lookup(const char *name) {
  for (size_t i = 0; i < binding_count; i++)
    if (!strcmp(name, bindings[i].name))
      return &bindings[i];
  return NULL;
}
#define PACKET_LIMIT 1048576
typedef struct {
  char *data;
  size_t n, capacity;
} Buffer;
static Buffer output, events;
static void put(Buffer *b, const char *s, size_t n) {
  if (n > PACKET_LIMIT - b->n)
    fail(0, "MITQ: message too large");
  if (b->n + n >= b->capacity) {
    b->capacity = 2 * (b->n + n + 1);
    char *p = realloc(b->data, b->capacity);
    if (!p)
      fail(0, "Out of memory");
    b->data = p;
  }
  memcpy(b->data + b->n, s, n);
  b->n += n;
  b->data[b->n] = 0;
}
static void adds(Buffer *b, const char *s) { put(b, s, strlen(s)); }
// Percent-encode strings on the wire. No user string is executable JS source.
static void encode_text(Buffer *b, const char *s, size_t n) {
  const char digits[] = "0123456789ABCDEF";
  adds(b, "\"");
  for (size_t j = 0; j < n; j++) {
    unsigned char c = s[j];
    if (isalnum(c) || c == '_' || c == '-' || c == '.')
      put(b, s + j, 1);
    else {
      char hex[] = {'%', digits[c >> 4], digits[c & 15]};
      put(b, hex, 3);
    }
  }
  adds(b, "\"");
}
static void encode_value(Buffer *b, Value v, int depth) {
  if (depth > 32)
    fail(0, "MITQ: nesting limit");
  if (v.str)
    encode_text(b, v.str->data, v.str->len);
  else if (v.type == NUMBER && isfinite(v.n)) {
    char buf[48];
    snprintf(buf, sizeof buf, "%.17g", v.n);
    adds(b, buf);
  } else if (v.type == V_BOOL)
    adds(b, v.n ? "true" : "false");
  else if (v.type == NIL)
    adds(b, "null");
  else if (v.arr) {
    adds(b, "[");
    for (size_t j = 0; j < v.arr->len; j++) {
      if (j)
        adds(b, ",");
      encode_value(b, v.arr->items[j], depth + 1);
    }
    adds(b, "]");
  } else
    fail(0, "MITQ: unsupported return value");
}
static _Noreturn void bad_packet(void) { fail(0, "MITQ: invalid message"); }
static Value decode_value(const char **pos, int depth) {
  if (depth > 32)
    bad_packet();
  const char *s = *pos;
  if (*s == '"') {
    const char *end = strchr(++s, '"');
    if (!end)
      bad_packet();
    Value v = string(end - s);
    size_t n = 0;
    while (s < end) {
      if (*s == '%') {
        if (end - s < 3 || digit(s[1]) >= 16 || digit(s[2]) >= 16)
          bad_packet();
        v.str->data[n++] = (char)(digit(s[1]) * 16 + digit(s[2]));
        s += 3;
      } else
        v.str->data[n++] = *s++;
    }
    v.str->len = n;
    *pos = end + 1;
    return v;
  }
  if (*s == '[') {
    s++;
    size_t count = 0, cap = 0;
    Value *items = NULL;
    if (*s != ']')
      for (;;) {
        if (count == cap) {
          cap = cap ? 2 * cap : 4;
          Value *next = vm_alloc(cap * sizeof(Value));
          if (items) {
            memcpy(next, items, count * sizeof(Value));
            vm_free(items);
          }
          items = next;
        }
        items[count++] = decode_value(&s, depth + 1);
        if (*s != ',')
          break;
        s++;
      }
    if (*s != ']')
      bad_packet();
    Value v = array(count);
    for (size_t i = 0; i < count; i++) {
      v.arr->items[i] = items[i];
      update_height(v.arr, items[i], 0);
    }
    if (items)
      vm_free(items);
    *pos = s + 1;
    return v;
  }
  if (!strncmp(s, "null", 4)) {
    *pos = s + 4;
    return (Value){.type = NIL};
  }
  if (!strncmp(s, "true", 4)) {
    *pos = s + 4;
    return make_bool(true);
  }
  if (!strncmp(s, "false", 5)) {
    *pos = s + 5;
    return make_bool(false);
  }
  if (*s != '-' && !isdigit((unsigned char)*s))
    bad_packet();
  char *end;
  double n = strtod(s, &end);
  if (end == s || !isfinite(n))
    bad_packet();
  *pos = end;
  return number(n);
}
static Value bridge_api(const char *mode, Value *args, size_t n, int at) {
  if (n != 2 || !args[0].str || !args[0].str->len || args[0].str->len > 64 ||
      memchr(args[0].str->data, 0, args[0].str->len))
    fail(at, "Ожидались имя (1–64 байта) и значение");
  Text *name = args[0].str;
  if (!strcmp(mode, "bind")) {
    if (in_callback || !args[1].fn || !args[1].fn->entry)
      fail(at, "webview.bind ожидает функцию MITQ до открытия окна");
    if (lookup(name->data))
      fail(at, "Имя уже зарегистрировано");
    if (binding_count == 128)
      fail(at, "Слишком много функций");
    Binding *binding = &bindings[binding_count++];
    strcpy(binding->name, name->data);
    binding->fn = args[1].fn;
  } else {
    if (!in_callback)
      fail(at, "webview.emit доступен внутри вызова из JavaScript");
    if (events.n)
      adds(&events, ",");
    adds(&events, "[");
    encode_value(&events, args[0], 0);
    adds(&events, ",");
    encode_value(&events, args[1], 0);
    adds(&events, "]");
  }
  return (Value){.type = NIL};
}
static void dispatch(const char *s) {
  Value req = decode_value(&s, 0);
  if (*s || !req.arr || req.arr->len != 2)
    bad_packet();
  Text *name = req.arr->items[0].str;
  Array *args = req.arr->items[1].arr;
  if (!name || !args || memchr(name->data, 0, name->len))
    bad_packet();
  Value *frame = vm_alloc(names * sizeof(Value));
#ifdef MITQ_COMPILER_RUNTIME
  Variable *fn = guest_dispatch;
  if (!fn)
    fail(0, "Missing WebView dispatcher");
  frame[fn->params[0]->id] = req.arr->items[0];
  frame[fn->params[1]->id] = req.arr->items[1];
#else
  Binding *binding = lookup(name->data);
  if (!binding)
    fail(0, "Функция не зарегистрирована");
  Variable *fn = binding->fn;
  if (fn->arity != args->len)
    fail(0, "Неверное число аргументов");
  for (size_t j = 0; j < args->len; j++)
    frame[fn->params[j]->id] = retain(args->items[j]);
#endif
  Value result = invoke(fn, frame, 1);
#ifdef MITQ_WEBVIEW_TEST
  if (!strcmp(name->data, "testDone"))
    bridge_done = true;
#endif
  adds(&output, "true,");
  encode_value(&output, result, 0);
  adds(&output, ",[");
  if (events.n)
    put(&output, events.data, events.n);
  adds(&output, "]");
}
static char *bridge_reply(const char *message) {
  if (!bridge_active() || !injected || in_callback || !message ||
      strncmp(message, key, 32) || message[32] != ':' ||
      strlen(message) > PACKET_LIMIT)
    return NULL;
  const char *id = message + 33, *s = id;
  while (isdigit((unsigned char)*s))
    s++;
  if (*s != ':' || s == id || s - id > 16)
    return NULL;
  output.n = events.n = 0;
#ifdef MITQ_COMPILER_RUNTIME
  guest_scope(true);
#endif
  if (!setjmp(recovery)) {
    in_callback = true;
    callback_budget = 2000000;
    dispatch(s + 1);
  } else {
    output.n = 0;
    adds(&output, "false,");
    encode_text(&output, callback_error, strlen(callback_error));
    adds(&output, ",[]");
  }
#ifdef MITQ_COMPILER_RUNTIME
  guest_scope(false);
#endif
  clear_scratch();
  char *script = alloc(output.n + 112);
  snprintf(script, output.n + 112, "window.__mitq_%s?.(%.*s,%s);", key,
           (int)(s - id), id, output.data);
  return script;
}
static void bridge_end(void) {
  key[0] = 0;
  injected = false;
  binding_count = 0;
#ifdef MITQ_COMPILER_RUNTIME
  guest_dispatch = NULL;
#endif
  free(output.data);
  free(events.data);
  output = (Buffer){0};
  events = (Buffer){0};
}
