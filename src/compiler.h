// Lower the parser's IR once, at build time. sp is a compiler variable:
// generated functions use fixed temporary slots, native labels and calls.
static void emit_bytes(FILE *out, const char *data, size_t n) {
  fputc('"', out);
  for (size_t j = 0; j < n; j++) {
    if (j && j % 128 == 0)
      fputs("\"\n\"", out);
    fprintf(out, "\\%03o", (unsigned char)data[j]);
  }
  fputc('"', out);
}
static void emit_constant(FILE *out, Value x) {
  switch (x.type) {
  case NUMBER: {
    uint64_t bits;
    memcpy(&bits, &x.n, sizeof bits);
    fprintf(out, "native_number(0x%llxULL)", (unsigned long long)bits);
    break;
  }
  case V_BOOL:
    fprintf(out, "make_bool(%d)", x.n != 0);
    break;
  case STRING:
    fputs("native_string(", out);
    emit_bytes(out, x.str->data, x.str->len);
    fprintf(out, ",%zu)", x.str->len);
    break;
  case NIL:
    fputs("(Value){.type=NIL}", out);
    break;
  default:
    fail(0, "Invalid MITQ literal");
  }
}
static void emit_body(FILE *out, size_t first, size_t end,
                      const bool *functions) {
  fprintf(out, "static Value body%zu(Value *locals,int calls){\n", first);
  size_t sp = 0, peak = 0;
  // The slot count is known after lowering. Write a fixed-width placeholder.
  fputs("Value *s=vm_alloc(sizeof(Value)*", out);
  long placeholder = ftell(out);
  fputs("                    ); Value result={.type=NIL};\n", out);
  for (size_t p = first; p < end; p++) {
    Instruction i = code[p];
    size_t n = i.arg, id = i.var ? i.var->id : 0;
    int at = i.line;
    fprintf(out, "L%zu:;\n", p);
    if (webview_enabled)
      fprintf(out,
              "if(in_callback && !--callback_budget) fail(%d,\"Превышен лимит "
              "инструкций обработчика\");\n",
              at);
    switch (i.op) {
    case LITERAL:
      fprintf(out, "s[%zu]=", sp++);
      emit_constant(out, i.value);
      fputs(";\n", out);
      break;
    case SKIP_SLOT:
      break;
    case LOAD_CALLABLE:
    case LOAD:
      fprintf(out, "s[%zu]=load_var(sym[%zu],locals,%d,%d);\n", sp++, id, at,
              i.op == LOAD_CALLABLE);
      break;
    case SET_ITEM:
    case STORE:
      sp -= n + 1;
      fprintf(out, "native_store(sym[%zu],locals,s+%zu,%zu,%d);\n", id, sp, n,
              at);
      break;
    case BUILD_ARRAY:
      sp -= n;
      fprintf(out, "s[%zu]=native_array(s+%zu,%zu,%d);\n", sp, sp, n, at);
      sp++;
      break;
    case GET_ITEM:
      sp--;
      fprintf(out, "s[%zu]=native_index(s[%zu],s[%zu],%d);\n", sp - 1, sp - 1,
              sp, at);
      break;
    case CALL_FN:
      sp -= n;
      fprintf(out, "s[%zu]=call_value(s[%zu].fn,s+%zu,%zu,%d,calls);\n", sp - 1,
              sp - 1, sp, n, at);
      break;
    case RET:
      fprintf(out, "result=s[%zu]; goto done;\n", --sp);
      break;
    case POP_VALUE:
      fprintf(out, "drop(s[%zu]);\n", --sp);
      break;
    case OP_AND:
    case OP_OR:
      --sp;
      fprintf(out, "check_bool(s[%zu],%d);if(%ss[%zu].n) goto L%zu;\n", sp, at,
              i.op == OP_AND ? "!" : "", sp, n);
      break;
    case CHECK_BOOL:
    case OP_NOT:
      fprintf(out, "check_bool(s[%zu],%d);\n", sp - 1, at);
      if (i.op == OP_NOT)
        fprintf(out, "s[%zu].n=!s[%zu].n;\n", sp - 1, sp - 1);
      break;
    case PRINT:
      sp -= n;
      fprintf(out, "native_print(s+%zu,%zu);\n", sp, n);
      break;
    case BRANCH:
      --sp;
      fprintf(out,
              "if(s[%zu].type!=V_BOOL)fail(%d,\"Условие должно давать true или "
              "false\"); if(!s[%zu].n)goto L%zu;\n",
              sp, at, sp, n);
      break;
    case JUMP:
      // A declaration is emitted as a separate C function.
      if (functions[p + 1])
        p = n - 1;
      else
        fprintf(out, "goto L%zu;\n", n);
      break;
    case LOOP:
      fprintf(
          out,
          "int64_t loop%zu=native_count(s[%zu],%d);if(!loop%zu)goto L%zu;\n", p,
          --sp, at, p, n);
      break;
    case NEXT:
      fprintf(out, "if(--loop%zu)goto L%zu;\n", n - 1, n);
      break;
    case NEG:
      fprintf(out, "s[%zu]=number(-numeric(s[%zu],%d));\n", sp - 1, sp - 1, at);
      break;
    default:
      --sp;
      fprintf(out,
              "{Value a=s[%zu],b=s[%zu]; "
              "s[%zu]=binary(%d,a,b,%d);drop(a);drop(b);}\n",
              sp - 1, sp, sp - 1, i.op, at);
    }
    if (sp > used)
      fail(at, "Invalid MITQ expression");
    if (sp > peak)
      peak = sp;
  }
  if (sp)
    fail(0, "Unbalanced expression");
  fprintf(out, "L%zu:; done: vm_free(s); return result;}\n", end);
  if (placeholder < 0 || fseek(out, placeholder, SEEK_SET) ||
      fprintf(out, "%20zu", peak + 1) != 20 || fseek(out, 0, SEEK_END))
    fail(0, "Cannot write native program");
}
static void generate_program(FILE *out) {
  if (!webview_enabled)
    fputs("#define MITQ_CONSOLE\n", out);
#ifdef MITQ_WEBVIEW_TEST
  fputs("#define MITQ_WEBVIEW_TEST\n", out);
#endif
  fputs("#include \"native.h\"\n", out);
  fprintf(out, "static Variable *sym[%zu];\n", names + 1);
  bool *functions = alloc((used + 1) * sizeof(bool));
  for (Variable *v = vars; v; v = v->next)
    if (v->entry)
      functions[v->entry] = true;
  for (Variable *v = vars; v; v = v->next)
    if (v->entry)
      emit_body(out, v->entry, code[v->entry - 1].arg, functions);
  emit_body(out, 0, used, functions);
  free(functions);
  fputs("int main(void){setup_console();\n", out);
  if (webview_enabled)
    fputs("webview_enabled=true;init_home();unpack_assets();\n", out);
  // Preserve the symbol IDs used by locals and callbacks.
  Variable **ordered = alloc((names + 1) * sizeof(*ordered));
  for (Variable *v = vars; v; v = v->next)
    ordered[v->id] = v;
  for (size_t j = 0; j < names; j++) {
    const char *name = ordered[j]->name;
    fprintf(out, "sym[%zu]=new_symbol(", j);
    emit_bytes(out, name, strlen(name));
    fprintf(out, ",%zu);\n", strlen(name));
  }
  free(ordered);
  for (Variable *v = vars; v; v = v->next)
    if (v->entry) {
      fprintf(out, "sym[%zu]->entry=body%zu;\n", v->id, v->entry);
      if (v->arity) {
        fprintf(out,
                "sym[%zu]->arity=%zu;sym[%zu]->params=alloc(%zu*sizeof("
                "Variable*));\n",
                v->id, v->arity, v->id, v->arity);
        for (size_t k = 0; k < v->arity; k++)
          fprintf(out, "sym[%zu]->params[%zu]=sym[%zu];\n", v->id, k,
                  v->params[k]->id);
      }
    }
  fputs("body0(NULL,0); native_cleanup(); return 0;}\n", out);
}

// A private staging directory keeps compiler outputs away from user files.
// The final executable is created exclusively by the publisher in bundle.h.
static bool readable(const char *path) {
  FILE *f = open_path(path, "rb");
  if (!f)
    return false;
  fclose(f);
  return true;
}
static char *compile_native(void) {
  char *dir = temp_app();
  remember_file(dir, true);
  atexit(cleanup_bundle);
  char *source = join_path(dir, "program.c");
#ifdef _WIN32
  char *binary = join_path(dir, "program.exe");
#else
  char *binary = join_path(dir, "program");
#endif
  FILE *out = new_file(source);
  if (!out)
    bundle_error("Не удалось создать временный файл", source);
  remember_file(source, false);
  generate_program(out);
  if (ferror(out) || fclose(out))
    fail(0, "Ошибка генерации C");
  char *base = self_path();
#ifdef _WIN32
  char *sep = strrchr(base, '\\');
#else
  char *sep = strrchr(base, '/');
#endif
  if (!sep)
    fail(0, "Не найден каталог MITQ");
  *sep = 0;
  const char *sdk = getenv("MITQ_SDK");
  char *sdk_path = NULL;
  if (!sdk || !*sdk) {
    static const char *paths[] = {"mitq-sdk", "../src", "src", NULL};
    sdk = NULL;
    for (int j = 0; paths[j]; j++) {
      char *candidate = join_path(base, paths[j]),
           *header = join_path(candidate, "native.h");
      bool ok = readable(header);
      free(header);
      if (ok) {
        sdk = sdk_path = candidate;
        break;
      }
      free(candidate);
    }
    if (!sdk)
      fail(0, "Задайте MITQ_SDK — путь к каталогу src с native.h");
  }
  const char *cc = getenv("MITQ_CC");
  char *local_cc = NULL;
  const char *args[32] = {0};
  int k = 0;
#ifdef _WIN32
  if (!cc || !*cc) {
    local_cc = join_path(base, "../.tools/ziglang/zig.exe");
    cc = readable(local_cc) ? local_cc : "gcc.exe";
  }
#else
  if (!cc || !*cc)
    cc = "cc";
#endif
  args[k++] = cc;
  const char *leaf = cc;
  for (const char *p = cc; *p; p++)
    if (*p == '/' || *p == '\\')
      leaf = p + 1;
  if (!strcmp(leaf, "zig") || !strcmp(leaf, "zig.exe")) {
    args[k++] = "cc";
#ifdef _WIN32
    args[k++] = "-target";
    args[k++] = "x86_64-windows-gnu";
#endif
  }
  args[k++] = "-std=c11";
  args[k++] = "-Os";
  args[k++] = "-ffp-contract=off";
  args[k++] = "-I";
  args[k++] = sdk;
  args[k++] = source;
  args[k++] = "-o";
  args[k++] = binary;
#ifdef _WIN32
  args[k++] = "-s";
  if (webview_enabled) {
    args[k++] = "-lshell32";
    args[k++] = "-luser32";
    args[k++] = "-lole32";
    args[k++] = "-luuid";
    args[k++] = "-lshlwapi";
  }
#elif !defined(__APPLE__)
  args[k++] = "-lm";
  if (webview_enabled)
    args[k++] = "-ldl";
#endif
  remember_file(binary, false);
  int status = launch(args);
  free(base);
  if (status || !readable(binary))
    bundle_error("Ошибка компиляции. Проверьте MITQ_CC и SDK", cc);
  free(local_cc);
  free(sdk_path);
  return binary;
}
