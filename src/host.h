// Restricted host interface for compiler.mtq. No source evaluation or
// instruction generation here. Reads only the input and named MITQ modules.
#include "bundle.h"
#include "module_name.h"
static char install_name[65], *install_data;
static size_t install_length;
#include "package_io.h"
typedef struct {
  Value *items;
  size_t n, cap;
} Sequence;
static Sequence *seqs;
static size_t nseq;
static const char *source_path;
static char *source_folder;
static bool run_script;
// Raw code and metadata are used only to relink the platform ABI.
static int emit_target = -1;
static const char *emit_code, *emit_data;
static void emit_files(Text *code, Text *data) {
  FILE *out = new_file(emit_code);
  if (!out)
    bundle_error("Cannot create code file", emit_code);
  FILE *meta = new_file(emit_data);
  if (!meta) {
    fclose(out);
    unlink_path(emit_code);
    bundle_error("Cannot create metadata file", emit_data);
  }
  bool ok = fwrite(code->data, 1, code->len, out) == code->len &&
            fwrite(data->data, 1, data->len, meta) == data->len;
  if (fclose(out))
    ok = false;
  if (fclose(meta))
    ok = false;
  if (!ok) {
    unlink_path(emit_code);
    unlink_path(emit_data);
    fail(0, "Cannot write bootstrap files");
  }
}
static Variable **guest;
static size_t guest_count, protected_sequences;
static bool guest_function(Variable *fn) {
  return fn && fn->id < guest_count && guest[fn->id] == fn;
}
static void release_buffers(size_t mark) {
  while (nseq > mark) {
    size_t i = --nseq;
    for (size_t j = 0; j < seqs[i].n; j++)
      drop(seqs[i].items[j]);
    if (seqs[i].items)
      vm_free(seqs[i].items);
  }
}
static void finish_host(void) {
  release_buffers(0);
  for (size_t i = 0; i < guest_count; i++) {
    drop(guest[i]->value);
    free(guest[i]);
  }
  free(guest);
  free(seqs);
  free(source_folder);
}
static void start_host(int argc, char **argv) {
  if (install_data) {
    compiler_host = true;
    return;
  }
  if (argc == 6 && !strcmp(argv[1], "emit")) {
    if (strlen(argv[3]) != 1 || argv[3][0] < '0' || argv[3][0] > '2')
      fail(0, "mitq emit file.mtq <0|1|2> file.code file.data");
    source_path = argv[2];
    emit_target = argv[3][0] - '0';
    emit_code = argv[4];
    emit_data = argv[5];
  } else if (argc == 2) {
    run_script = true;
    source_path = argv[1];
  } else {
    if ((argc != 3 && !(argc == 5 && !strcmp(argv[3], "-o"))) ||
        strcmp(argv[1], "build"))
      fail(0, "mitqc build main.mtq [-o output]");
    source_path = argv[2];
    build_output = output_name(source_path, argc == 5 ? argv[4] : NULL);
  }
  size_t length = 0;
  for (size_t i = 0; source_path[i]; i++)
    if (source_path[i] == '/' || source_path[i] == '\\')
      length = i + 1;
  if (length) {
    source_folder = alloc(length + 1);
    memcpy(source_folder, source_path, length);
    script_dir = source_folder;
  }
  compiler_host = true;
}
static Value bytes_value(const void *p, size_t n) {
  Value v = string(n);
  if (n)
    memcpy(v.str->data, p, n);
  return v;
}
static Value host_read(FILE *in, size_t limit, int at) {
  long n = file_size(in, source_path);
  if ((size_t)n > limit)
    fail(at, "Слишком большой исходный файл");
  Value v = string(n);
  read_bytes(in, v.str->data, n);
  fclose(in);
  if (memchr(v.str->data, 0, n))
    fail(at, "Недопустимый нулевой байт");
  return v;
}
static Value host_module(const char *name, int at) {
  if (!valid_package(name))
    fail(at, "Недопустимое имя пакета");
  char leaf[80];
  snprintf(leaf, sizeof leaf, "%s.mtq", name);
  FILE *in = NULL;
  if (strcmp(name, "webview")) {
    char *path = join_path(script_dir, leaf);
    in = open_path(path, "rb");
    free(path);
  }
  if (!in) {
    init_home();
    char *path = join_path(home, leaf);
    in = open_path(path, "rb");
    free(path);
  }
  if (!in) {
    fprintf(stderr,
            "Строка %d. Модуль %s не найден рядом со скриптом и не установлен. "
            "Используйте mitq install %s\n",
            at, name, name);
    exit(1);
  }
  Value v = host_read(in, 1048576, at);
  if (!v.str->len)
    fail(at, "Ошибка чтения пакета");
  return v;
}
static uint32_t host_index(Value v, int at) {
  double x = numeric(v, at);
  if (!(x >= 0 && x <= UINT32_MAX && x == (uint32_t)x))
    fail(at, "Invalid host index");
  return (uint32_t)x;
}
static Value host_call(Value *a, size_t count, int at) {
  if (!count || !a[0].str)
    fail(at, "Invalid compiler host operation");
  const char *op = a[0].str->data;
#define IS(s, n) (count == (n) + 1 && !strcmp(op, s))
#define IDX(i) host_index(a[i], at)
  Value nil = {.type = NIL};
  if (IS("install", 0)) {
    return bytes_value(install_name, strlen(install_name));
  }
  if (IS("source", 0) && install_data)
    return bytes_value(install_data, install_length);
  if (IS("nil", 0))
    return nil;
  if (IS("run", 0))
    return make_bool(run_script);
  if (IS("callback", 0))
    return make_bool(in_callback);
  if (IS("type", 1))
    return number(a[1].type);
  if (IS("write", 1)) {
    display(a[1]);
    return nil;
  }
  if (IS("read", 1) && !in_callback)
    return read_input(IDX(1));
  if (IS("numeric", 2))
    return number(numeric(a[1], IDX(2)));
  if (IS("number", 2) || IS("append", 3)) {
    return builtin_call(count == 3 ? "num" : "append", a + 1, count - 2,
                        IDX(count - 1));
  }
  if (IS("index", 3)) {
    size_t k = index_of(a[1], a[2], IDX(3));
    return retain(a[1].arr->items[k]);
  }
  if (IS("binary", 4) && IDX(1) >= 16 && IDX(1) <= 25) {
    static const int ops[] = {'+', '-', '*', '/', EQ, NE, '<', LE, '>', GE};
    return binary(ops[IDX(1) - 16], a[2], a[3], IDX(4));
  }
  if (IS("count", 2)) {
    double x = numeric(a[1], IDX(2));
    if (!(x >= 0 && x < 0x1p63) || x != floor(x))
      fail(IDX(2), "Для repeat нужно целое неотрицательное число");
    return a[1];
  }
  if (IS("web", 1) && !in_callback) {
    webview_enabled = a[1].n != 0;
    return nil;
  }
  if (IS("bind", 1) && !in_callback && webview_enabled && a[1].fn &&
      !guest_function(a[1].fn) && a[1].fn->arity == 2 && a[1].fn->entry) {
    guest_dispatch = a[1].fn;
    return nil;
  }
  if (IS("window", 3) && a[1].str && a[2].arr && webview_enabled &&
      !strncmp(a[1].str->data, "webview.", 8) &&
      strcmp(a[1].str->data + 8, "bind")) {
    return window_call(a[1].str->data + 8, a[2].arr->items, a[2].arr->len,
                       IDX(3));
  }
  if (IS("symbol", 3) && a[1].str && !in_callback && run_script) {
    Variable *v = alloc(sizeof *v + a[1].str->len + 1);
    memcpy(v->name, a[1].str->data, a[1].str->len);
    v->entry = a[2].n != 0;
    v->arity = IDX(3);
    v->id = guest_count;
    Variable **p = realloc(guest, (guest_count + 1) * sizeof *p);
    if (!p)
      fail(at, "Недостаточно памяти");
    guest = p;
    guest[guest_count++] = v;
    return nil;
  }
  if (IS("callee", 2)) {
    if (!guest_function(a[1].fn))
      fail(IDX(2), "Значение нельзя вызвать как функцию");
    return number(a[1].fn->id);
  }
  if (IS("release", 1) && IDX(1) <= nseq && IDX(1) >= protected_sequences) {
    release_buffers(IDX(1));
    return nil;
  }
  if (in_callback && (IS("module", 2) || IS("beginFile", 3) || IS("source", 0)))
    fail(at, "Invalid callback operation");
  if (IS("source", 0) && run_script && !strcmp(source_path, "-")) {
    size_t n = 0, cap = 8192;
    char *buf = alloc(cap);
    for (;;) {
      n += fread(buf + n, 1, cap - n, stdin);
      if (n < cap)
        break;
      if (cap >= max_app)
        fail(1, "Слишком большой исходный файл");
      cap *= 2;
      char *next = realloc(buf, cap);
      if (!next)
        fail(1, "Недостаточно памяти");
      buf = next;
    }
    if (ferror(stdin))
      fail(1, "Ошибка чтения");
    if (memchr(buf, 0, n))
      fail(1, "Недопустимый нулевой байт");
    Value source = bytes_value(buf, n);
    free(buf);
    return source;
  }
  if (IS("source", 0))
    return host_read(open_path(source_path, "rb"), max_app, 1);
  if (IS("emitting", 0))
    return make_bool(emit_target >= 0);
  if (IS("emit", 2) && emit_target >= 0 && a[1].str && a[2].str &&
      !in_callback) {
    emit_files(a[1].str, a[2].str);
    return nil;
  }
  if (IS("target", 0)) {
    if (emit_target >= 0)
      return number(emit_target);
#ifdef _WIN32
    return number(1);
#elif defined(__aarch64__)
    return number(2);
#else
    return number(0);
#endif
  }
  if (IS("error", 2) && a[2].str)
    fail(IDX(1), a[2].str->data);
  if (IS("module", 2) && a[1].str)
    return host_module(a[1].str->data, IDX(2));
  if (IS("templates", 0)) {
    if (!runtime_pack)
      init_templates();
    return bytes_value(runtime_pack, pack_size);
  }
  if (IS("zeros", 1) && IDX(1) <= MTQ_CODE_LIMIT)
    return string(IDX(1));
  if (IS("locate", 3) && a[1].str && a[2].str && a[2].str->len) {
    Text *s = a[1].str, *tag = a[2].str;
    for (size_t i = IDX(3); i + tag->len <= s->len; i++)
      if (s->data[i] == tag->data[0] &&
          !memcmp(s->data + i, tag->data, tag->len))
        return number(i);
    return number(-1);
  }
  if (IS("beginFile", 3) && a[1].str && a[2].str && build_output &&
      !pending_output)
    return number(begin_image(a[1].str, a[2].str, IDX(3)));
  if (IS("finishFile", 2) && !in_callback && pending_output && a[1].str &&
      a[2].str) {
    finish_image(a[1].str, a[2].str);
    return nil;
  }
  if (IS("floor", 1))
    return number(floor(numeric(a[1], at)));
  if (IS("f64", 1)) {
    double x = numeric(a[1], at);
    return bytes_value(&x, 8);
  }
  if (IS("u32", 1) || IS("chr", 1)) {
    double x = numeric(a[1], at);
    if (!(x >= -4294967296.0 && x < 4294967296.0))
      fail(at, "Invalid word");
    uint32_t word = (uint32_t)(int64_t)x;
    return bytes_value(&word, op[0] == 'u' ? 4 : 1);
  }
  if (IS("parse", 2) && a[1].str) {
    char *end;
    double x = strtod(a[1].str->data, &end);
    if (!isfinite(x) || end == a[1].str->data || *end)
      fail(IDX(2), "Некорректное число");
    return number(x);
  }
  if (IS("vector", 0)) {
    if (nseq >= 65536)
      fail(at, "Too many buffers");
    Sequence *p = realloc(seqs, (nseq + 1) * sizeof *p);
    if (!p)
      fail(at, "Недостаточно памяти");
    seqs = p;
    seqs[nseq] = (Sequence){0};
    return number(nseq++);
  }
  if (count >= 2 && a[1].str) {
    Text *t = a[1].str;
    if (IS("size", 1))
      return number(t->len);
    if (IS("byte", 2)) {
      size_t i = IDX(2);
      return number(i < t->len ? (unsigned char)t->data[i] : -1);
    }
    if (IS("slice", 3)) {
      size_t i = IDX(2), end = IDX(3);
      if (end < i || end > t->len)
        fail(at, "Invalid slice");
      return bytes_value(t->data + i, end - i);
    }
  }
  if (count >= 2 && a[1].type == NUMBER && IDX(1) < nseq) {
    Sequence *s = seqs + IDX(1);
    if (IS("step", 2) && IDX(2) < s->n) {
      Value row = s->items[IDX(2)];
      if (in_callback && !--callback_budget)
        fail(row.arr && row.arr->len >= 4 ? (int)row.arr->items[3].n : 0,
             "Превышен лимит инструкций обработчика");
      return retain(row);
    }
    if (IS("items", 4)) {
      size_t i = IDX(2), n = IDX(3);
      if (i > s->n || n > s->n - i)
        fail(at, "Invalid slice");
      Value out = array(n);
      for (size_t k = 0; k < n; k++) {
        out.arr->items[k] = retain(s->items[i + k]);
        update_height(out.arr, s->items[i + k], IDX(4));
      }
      return out;
    }
    if (IS("lookup", 4) && IDX(2) < guest_count &&
        (!s->n || s->n == guest_count)) {
      Variable *v = guest[IDX(2)];
      if (!strcmp(v->name, "__io") && !v->entry && !v->value.type &&
          (!s->n || !s->items[v->id].type))
        fail(IDX(3),
             a[4].n ? "Неизвестная функция" : "Неизвестная переменная __io");
      return load_var(v, s->n ? s->items : NULL, IDX(3), a[4].n != 0);
    }
    if (IDX(1) < protected_sequences && !IS("size", 1) && !IS("get", 2) &&
        !IS("find", 2))
      fail(at, "Read-only callback data");
    if (IS("clear", 1)) {
      while (s->n)
        drop(s->items[--s->n]);
      return nil;
    }
    if (IS("reserve", 2) && !s->items && IDX(2) == guest_count) {
      s->n = s->cap = guest_count;
      s->items = vm_alloc((s->n + 1) * sizeof(Value));
      return nil;
    }
    if (IS("assign", 6) && IDX(2) < guest_count && IDX(3) < nseq &&
        (!s->n || s->n == guest_count) && (!in_callback || s->n)) {
      Variable *v = guest[IDX(2)];
      Sequence *stack = seqs + IDX(3);
      size_t i = IDX(4), n = IDX(5);
      if (i >= stack->n || n >= stack->n - i)
        fail(at, "Invalid assignment");
      Value *dest = s->n ? s->items + v->id : &v->value;
      if (n && !dest->type)
        *dest = load_var(v, s->items, IDX(6), false);
      set_item(dest, stack->items + i, n, retain(stack->items[i + n]), IDX(6));
      return nil;
    }
    if (IS("size", 1))
      return number(s->n);
    if (IS("push", 2) || (IS("slot", 3) && IDX(2) == s->n)) {
      if (s->n == s->cap) {
        size_t cap = s->cap ? s->cap * 2 : 16;
        if (cap > MTQ_CODE_LIMIT)
          fail(at, "Слишком большая программа");
        Value *p = vm_alloc(cap * sizeof *p);
        if (s->items) {
          memcpy(p, s->items, s->n * sizeof *p);
          vm_free(s->items);
        }
        if (!p)
          fail(at, "Недостаточно памяти");
        s->items = p;
        s->cap = cap;
      }
      s->items[s->n] = retain(a[count - 1]);
      return number(s->n++);
    }
    if (IS("get", 2) || IS("set", 3) || IS("slot", 3)) {
      size_t i = IDX(2);
      if (i >= s->n)
        fail(at, "Invalid buffer index");
      if (count == 3)
        return retain(s->items[i]);
      drop(s->items[i]);
      s->items[i] = retain(a[3]);
      return nil;
    }
    if (IS("find", 2) && a[2].str) {
      for (size_t i = 0; i < s->n; i++) {
        Text *t = s->items[i].str;
        if (t && t->len == a[2].str->len &&
            !memcmp(t->data, a[2].str->data, t->len))
          return number(i);
      }
      return number(-1);
    }
    if (IS("join", 1)) {
      size_t total = 0;
      for (size_t i = 0; i < s->n; i++) {
        if (!s->items[i].str || (total += s->items[i].str->len) > max_app)
          fail(at, "Invalid byte buffer");
      }
      Value out = string(total);
      size_t pos = 0;
      for (size_t i = 0; i < s->n; i++) {
        Text *t = s->items[i].str;
        memcpy(out.str->data + pos, t->data, t->len);
        pos += t->len;
      }
      return out;
    }
  }
  fail(at, "Invalid compiler host arguments");
#undef IDX
#undef IS
}

#ifdef MITQ_COMPILER_RUNTIME
static void guest_scope(bool entering) {
  if (entering)
    protected_sequences = nseq;
  else {
    nseq = protected_sequences;
    protected_sequences = 0;
  }
}
#endif
