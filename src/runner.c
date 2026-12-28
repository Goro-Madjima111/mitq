// This translation unit has no parser, bytecode loop for the user program.
// The linker places a named, read-only text region in the platform image.
#include "native.h"

#include "abi.h"
#ifdef MITQ_COMPILER_RUNTIME
#include "host.h"
#endif
#ifdef MITQ_TEXT
// clang-format off
__asm__(".text\n.balign 16\n.globl " ASM_NAME(mitq_region) "\n"
        ASM_NAME(mitq_region) ":\n.ascii \"" TEXT_TAG "\"\n"
#ifdef _WIN32
        "mitq_text:\n.seh_proc mitq_text\n"
        ".incbin \"" STR(MITQ_TEXT) "\",0,5\n.seh_pushreg %rbx\n"
        ".incbin \"" STR(MITQ_TEXT) "\",5,2\n.seh_pushreg %r12\n"
        ".incbin \"" STR(MITQ_TEXT) "\",7,4\n.seh_stackalloc 40\n.seh_endprologue\n"
        ".incbin \"" STR(MITQ_TEXT) "\",11\n.seh_endproc\n"
#else
        ".incbin \"" STR(MITQ_TEXT) "\"\n"
#endif
        ".balign 8\n.globl " ASM_NAME(mitq_data) "\n"
        ASM_NAME(mitq_data) ":\n.long 2f-1f\n1:\n.incbin \"" STR(MITQ_DATA) "\"\n2:\n");
// clang-format on
extern const unsigned char mitq_data[];
static size_t data_cursor;
static void program_bytes(FILE *in, void *p, size_t n) {
  (void)in;
  uint32_t length;
  memcpy(&length, mitq_data, 4);
  if (n > length - data_cursor)
    fail(0, "Invalid bootstrap data");
  memcpy(p, mitq_data + 4 + data_cursor, n);
  data_cursor += n;
}
#else
#define program_bytes read_bytes
__asm__(".text\n.balign 16\n.globl " ASM_NAME(mitq_region) "\n" ASM_NAME(
    mitq_region) ":\n.ascii \"" TEXT_TAG "\"\n"
#ifdef _WIN32
                 "mitq_text:\n"
                 // Every generated body has the same callee-saved registers and
                 // stack layout. Provide unwind data for callback error
                 // recovery.
                 ".seh_proc mitq_text\n.space 5,0\n.seh_pushreg %rbx\n"
                 ".space 2,0\n.seh_pushreg %r12\n.space 4,0\n.seh_stackalloc "
                 "40\n"
                 ".seh_endprologue\n.space " STR(
                     MTQ_CAPACITY) "-11,0\n.seh_endproc\n"
#else
                 ".space " STR(MTQ_CAPACITY) ",0\n"
#endif
);
#endif
extern const unsigned char mitq_region[];

typedef struct {
  Value *locals, *slots, result;
  int depth;
  int64_t loops[256];
} NativeFrame;
typedef int (*Helper)(NativeFrame *, uint32_t, uint64_t, int);
typedef void (*Body)(NativeFrame *, const Helper *);
static Variable **symbols;
static Value *constants;
static ProgramHeader header;

// Arguments common to each native call: frame, slot, immediate, source line.
#define FN(name)                                                               \
  static int rt_##name(NativeFrame *f, uint32_t slot, uint64_t arg, int line)
#define S (f->slots + slot)
#define V (*S)
#define STEP()                                                                 \
  do {                                                                         \
    if (in_callback && !compiler_host && !--callback_budget)                   \
      fail(line, "Превышен лимит инструкций обработчика");                     \
  } while (0)
FN(constant) {
  STEP();
  V = retain(constants[arg]);
  return 0;
}
FN(load) {
  STEP();
  V = load_var(symbols[arg], f->locals, line, false);
  return 0;
}
FN(callee) {
  STEP();
  V = load_var(symbols[arg], f->locals, line, true);
  return 0;
}
FN(store) {
  STEP();
  native_store(symbols[arg >> 32], f->locals, S, (uint32_t)arg, line);
  return 0;
}
FN(array) {
  STEP();
  V = native_array(S, arg, line);
  return 0;
}
FN(index) {
  STEP();
  V = native_index(V, S[1], line);
  return 0;
}
FN(call) {
  STEP();
  V = call_value(V.fn, S + 1, arg, line, f->depth);
  return 0;
}
FN(result) {
  STEP();
  f->result = V;
  return 0;
}
FN(discard) {
  STEP();
  drop(V);
  return 0;
}
FN(boolean) {
  STEP();
  check_bool(V, line);
  return V.n != 0;
}
FN(invert) {
  STEP();
  check_bool(V, line);
  V.n = !V.n;
  return 0;
}
FN(print) {
  STEP();
  native_print(S, arg);
  return 0;
}
FN(branch) {
  STEP();
  if (V.type != V_BOOL)
    fail(line, "Условие должно давать true или false");
  return V.n != 0;
}
FN(loop) {
  STEP();
  f->loops[arg] = native_count(V, line);
  return f->loops[arg] != 0;
}
FN(next) {
  STEP();
  return --f->loops[arg] != 0;
}
FN(neg) {
  STEP();
  V = number(-numeric(V, line));
  return 0;
}
FN(tick) {
  STEP();
  return 0;
}
#define BINARY(name, op)                                                       \
  FN(name) {                                                                   \
    STEP();                                                                    \
    Value a = V, b = S[1];                                                     \
    V = binary(op, a, b, line);                                                \
    drop(a);                                                                   \
    drop(b);                                                                   \
    return 0;                                                                  \
  }
BINARY(add, '+')
BINARY(sub, '-')
BINARY(mul, '*')
BINARY(divide, '/')
BINARY(eq, EQ)
BINARY(ne, NE)
BINARY(lt, '<')
BINARY(le, LE)
BINARY(gt, '>')
BINARY(ge, GE)
#undef V
#undef S
#define ADDRESS(name) rt_##name,
static const Helper helpers[] = {HELPERS(ADDRESS)};

static Value invoke(Variable *fn, Value *locals, int depth) {
  NativeFrame *f = vm_alloc(sizeof *f);
  f->locals = locals;
  f->slots = vm_alloc((size_t)fn->slots * sizeof(Value));
  f->result = (Value){.type = NIL};
  f->depth = depth;
  Body body = (Body)(mitq_region + sizeof(TEXT_TAG) - 1 + fn->entry);
  body(f, helpers);
  Value result = f->result;
  vm_free(f->slots);
  vm_free(f);
  return result;
}

static uint32_t read_u32(FILE *in) {
  uint32_t n;
  program_bytes(in, &n, sizeof n);
  return n;
}
static void require_format(bool ok) {
  if (!ok)
    fail(0, "Повреждены данные программы MITQ");
}
static void read_program(FILE *in) {
  program_bytes(in, &header, sizeof header);
  require_format(
      header.magic == PROGRAM_MAGIC && header.code_size &&
      header.code_size <= MTQ_CAPACITY && header.slots <= MTQ_CODE_LIMIT &&
      header.symbols <= MTQ_CODE_LIMIT && header.constants <= MTQ_CODE_LIMIT);
  symbols = alloc((header.symbols + 1) * sizeof *symbols);
  for (uint32_t i = 0; i < header.symbols; i++) {
    SymbolHeader h;
    program_bytes(in, &h, sizeof h);
    require_format(h.length && h.length < max_app &&
                   h.entry < header.code_size && h.slots <= MTQ_CODE_LIMIT &&
                   h.arity <= header.symbols);
    char *name = alloc(h.length);
    program_bytes(in, name, h.length);
    Variable *v = symbols[i] = new_symbol(name, h.length);
    free(name);
    v->entry = h.entry;
    v->slots = h.slots;
    v->arity = h.arity;
  }
  for (uint32_t i = 0; i < header.symbols; i++) {
    Variable *v = symbols[i];
    if (v->arity)
      v->params = alloc(v->arity * sizeof *v->params);
    for (size_t j = 0; j < v->arity; j++) {
      uint32_t index = read_u32(in);
      require_format(index < header.symbols);
      v->params[j] = symbols[index];
    }
  }
  constants = alloc((header.constants + 1) * sizeof *constants);
  for (uint32_t i = 0; i < header.constants; i++) {
    uint32_t t = read_u32(in);
    if (t == STRING) {
      uint32_t n = read_u32(in);
      require_format(n < max_app);
      constants[i] = string(n);
      program_bytes(in, constants[i].str->data, n);
    } else {
      require_format(t == NUMBER || t == V_BOOL || t == NIL);
      constants[i].type = t;
      program_bytes(in, &constants[i].n, sizeof(double));
    }
  }
}
int main(int argc, char **argv) {
  setup_console();
#ifdef MITQ_TEXT
  FILE *in = NULL;
#else
  char *self = self_path();
  FILE *in = open_path(self, "rb");
  if (!in || !app_marker.offset || fseek(in, app_marker.offset, SEEK_SET))
    bundle_error("Ошибка загрузки приложения", self);
  free(self);
#endif
  read_program(in);
#ifdef MITQ_COMPILER_RUNTIME
  require_format(header.kind == APP_COMPILER);
  if (argc == 1 || (argc == 2 && !strcmp(argv[1], "--help"))) {
    puts("mitq <file.mtq> | mitq -\nmitq build main.mtq [-o output]\nmitq "
         "install webview | mitq install <file.mtq | https://.../name.mtq> | "
         "mitq list | mitq remove <name>");
    if (in)
      fclose(in);
    return 0;
  }
  {
#ifdef MITQ_TEXT
    init_templates();
#else
    pack_size = read_u32(in);
    require_format(pack_size && pack_size <= max_app);
    unsigned char *pack = alloc(pack_size);
    program_bytes(in, pack, pack_size);
    runtime_pack = pack;
#endif
#ifdef _WIN32
    int count;
    LPWSTR *args = CommandLineToArgvW(GetCommandLineW(), &count);
    if (!args || count != argc)
      return 1;
    for (int i = 1; i < count; i++)
      argv[i] = utf8(args[i]);
    LocalFree(args);
#endif
    if (!strcmp(argv[1], "install") || !strcmp(argv[1], "remove") ||
        !strcmp(argv[1], "list")) {
      int status = package_cli(argc, argv);
      if (status || !install_data) {
        if (in)
          fclose(in);
        return status;
      }
    }
    start_host(argc, argv);
  }
#else
  (void)argc;
  (void)argv;
  require_format(header.kind <= APP_WEBVIEW);
  if (header.kind == APP_WEBVIEW) {
    webview_enabled = true;
    init_home();
    unpack_assets(in);
  }
#endif
  if (in)
    fclose(in);
  Variable root = {.slots = header.slots};
  invoke(&root, NULL, 0);
#ifdef MITQ_COMPILER_RUNTIME
  if (install_data && save_package(install_name, install_data, install_length))
    return 1;
  finish_host();
#ifndef MITQ_RUNTIME
  free((void *)runtime_pack);
#endif
#endif
  for (size_t i = 0; i < header.constants; i++)
    drop(constants[i]);
  free(constants);
  free(symbols);
  native_cleanup();
  return 0;
}
