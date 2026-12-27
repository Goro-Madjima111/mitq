#include "runtime.h"
static bool building;
static Variable *current;
static Variable *intern(const char *start, size_t length) {
  for (Variable *v = vars; v; v = v->next)
    if (strlen(v->name) == length && !memcmp(start, v->name, length))
      return v;
  return new_symbol(start, length);
}
static char *cursor, *start;
static int line = 1, token;
static Value literal;
static size_t length;
static char *escape(char *out) {
  char c = *cursor++;
  const char *codes = "abfnrtv\\\"";
  const char *pos = c ? strchr(codes, c) : NULL;
  if (pos) {
    *out++ = "\a\b\f\n\r\t\v\\\""[pos - codes];
    return out;
  }
  unsigned count = 3, base = 8, v = 0;
  if (c == 'x' || c == 'u' || c == 'U') {
    base = 16;
    count = c == 'x' ? 2 : c == 'u' ? 4 : 8;
  } else
    cursor--;
  for (unsigned i = 0; i < count; i++) {
    unsigned d = digit(*cursor);
    if (d >= base)
      fail(line, "Ошибка в строке");
    v = v * base + d;
    cursor++;
  }
  if (count <= 3) {
    if (v > 255)
      fail(line, "Ошибка в строке");
    *out++ = (char)v;
  } else {
    if (v > 0x10ffff || (v >= 0xd800 && v <= 0xdfff))
      fail(line, "Ошибка в строке");
    if (v < 128)
      *out++ = (char)v;
    else {
      if (v < 2048)
        *out++ = 192 | (v >> 6);
      else {
        if (v < 65536)
          *out++ = 224 | (v >> 12);
        else {
          *out++ = 240 | (v >> 18);
          *out++ = 128 | ((v >> 12) & 63);
        }
        *out++ = 128 | ((v >> 6) & 63);
      }
      *out++ = 128 | (v & 63);
    }
  }
  return out;
}
static Value quoted(void) {
  char *end = cursor;
  while (*end != '"') {
    if (!*end || *end == '\n')
      fail(line, "Незакрытая строка");
    if (*end == '\\' && end[1])
      end++;
    end++;
  }
  Value v = string(end - cursor);
  char *out = v.str->data;
  while (cursor < end) {
    if (*cursor == '\\') {
      cursor++;
      out = escape(out);
    } else
      *out++ = *cursor++;
  }
  cursor++;
  v.str->len = out - v.str->data;
  return v;
}
static Value decimal(void) {
  bool hex = start[0] == '0' && (start[1] == 'x' || start[1] == 'X');
  cursor = start + (hex ? 2 : 0);
  bool dot = false, exp = false;
  while (*cursor) {
    char c = *cursor;
    if (digit(c) < (hex && !exp ? 16u : 10u)) {
      cursor++;
      continue;
    }
    if (c == '_' && cursor > start &&
        digit(cursor[-1]) < (hex && !exp ? 16u : 10u) &&
        digit(cursor[1]) < (hex && !exp ? 16u : 10u)) {
      cursor++;
      continue;
    }
    if (c == '.' && !dot && !exp) {
      dot = true;
      cursor++;
      continue;
    }
    if (!exp && (hex ? (c == 'p' || c == 'P') : (c == 'e' || c == 'E'))) {
      exp = true;
      cursor++;
      if (*cursor == '+' || *cursor == '-')
        cursor++;
      continue;
    }
    break;
  }
  char *buf = alloc(cursor - start + 1), *w = buf, *end;
  for (char *s = start; s < cursor; s++)
    if (*s != '_')
      *w++ = *s;
  double n = strtod(buf, &end);
  if (end != w || !isfinite(n) || (hex && !exp) || *cursor == '_' ||
      (!dot && !exp && buf[0] == '0' && strpbrk(buf, "89")))
    fail(line, "Некорректное число");
  free(buf);
  return number(n);
}
static void scan(void) {
  for (;;) {
    while (isspace((unsigned char)*cursor))
      if (*cursor++ == '\n')
        line++;
    if (!strncmp(cursor, "//", 2)) {
      cursor += strcspn(cursor, "\n");
      continue;
    }
    if (strncmp(cursor, "/*", 2))
      break;
    cursor += 2;
    while (strncmp(cursor, "*/", 2)) {
      if (!*cursor)
        fail(line, "Незакрытый комментарий");
      if (*cursor++ == '\n')
        line++;
    }
    cursor += 2;
  }
  start = cursor;
  unsigned char c = *cursor;
  if (!c) {
    token = END;
    return;
  }
  cursor++;
  if (c == '"') {
    literal = quoted();
    token = LITERAL;
  } else if (isdigit(c) || (c == '.' && isdigit((unsigned char)*cursor))) {
    literal = decimal();
    token = LITERAL;
  } else if (isalpha(c) || c == '_' || c >= 128) {
    while (isalnum((unsigned char)*cursor) || *cursor == '_' ||
           (unsigned char)*cursor >= 128)
      cursor++;
    token = NAME;
    if (cursor - start == 3 && !memcmp(start, "and", 3))
      token = OP_AND;
    if (cursor - start == 2 && !memcmp(start, "or", 2))
      token = OP_OR;
    if (cursor - start == 3 && !memcmp(start, "not", 3))
      token = OP_NOT;
  } else if ((c == '&' || c == '|') && *cursor == c) {
    cursor++;
    token = c == '&' ? OP_AND : OP_OR;
  } else if (c == '!' && *cursor != '=') {
    token = OP_NOT;
  } else if (*cursor == '=' && strchr("=!<>", c)) {
    cursor++;
    token = c == '=' ? EQ : c == '!' ? NE : c == '<' ? LE : GE;
  } else
    token = c;
  length = cursor - start;
}
static bool word(const char *s) {
  return token == NAME && strlen(s) == length && !memcmp(start, s, length);
}
static bool take(int t) {
  if (token != t)
    return false;
  scan();
  return true;
}
static void need(int t) {
  if (!take(t)) {
    char buf[80];
    snprintf(buf, sizeof buf, "Ожидалось \"%c\"", t);
    fail(line, buf);
  }
}

static const char *module_name;
static void identifier(void) {
  if (token != NAME || word("true") || word("false") || word("if") ||
      word("else") || word("fn") || word("return") || word("print") ||
      word("repeat") || word("import"))
    fail(line, "Ожидалось имя");
}
static Variable *member(const char *module) {
  size_t size = strlen(module) + 1 + length;
  char *s = alloc(size + 1);
  strcpy(s, module);
  strcat(s, ".");
  memcpy(s + strlen(module) + 1, start, length);
  Variable *v = intern(s, size);
  free(s);
  return v;
}
static Variable *variable(void) {
  if (module_name && !word("input") && !word("num") && !word("append") &&
      !word("len"))
    return member(module_name);
  return intern(start, length);
}
static bool installed_import(const char *s);
static Variable *reference(void) {
  Variable *v = variable();
  scan();
  if (take('.')) {
    if (!installed_import(v->name))
      fail(line, "Сначала добавьте import для пакета");
    identifier();
    v = member(v->name);
    scan();
    if (!v->entry && !builtin(v))
      fail(line, "Нет такой функции в пакете");
  }
  return v;
}
typedef struct {
  int op, line;
  size_t arg;
  Variable *var;
  Value value;
} Instruction;
static Instruction *code;
static size_t used, capacity;
static size_t emit(int op, int at) {
  if (used == capacity) {
    capacity = capacity ? capacity * 2 : 64;
    Instruction *p = realloc(code, capacity * sizeof *code);
    if (!p)
      fail(at, "Недостаточно памяти");
    code = p;
  }
  code[used] = (Instruction){.op = op, .line = at};
  return used++;
}

static int precedence(int op) {
  switch (op) {
  case OP_OR:
    return 1;
  case OP_AND:
    return 2;
  case EQ:
  case NE:
    return 3;
  case '<':
  case '>':
  case LE:
  case GE:
    return 4;
  case '+':
  case '-':
    return 5;
  case '*':
  case '/':
    return 6;
  default:
    return 0;
  }
}
static void expression(int min, int depth);
static size_t arguments(int end, int depth) {
  size_t count = 0;
  if (!take(end)) {
    do {
      expression(1, depth + 1);
      count++;
    } while (take(','));
    need(end);
  }
  return count;
}
// The callee is evaluated before its arguments and remains below them on the
// stack.
static void postfix(int depth) {
  while (token == '(' || token == '[') {
    int at = line;
    if (take('(')) {
      size_t n = arguments(')', depth);
      size_t i = emit(CALL_FN, at);
      code[i].arg = n;
    } else {
      need('[');
      expression(1, depth + 1);
      need(']');
      emit(GET_ITEM, at);
    }
  }
}
static void expression(int min, int depth) {
  if (depth > 256)
    fail(line, "Слишком глубокая вложенность");
  int at = line;
  if (take('(')) {
    expression(1, depth + 1);
    need(')');
  } else if (token == '-' || token == OP_NOT) {
    int op = token;
    scan();
    expression(7, depth + 1);
    emit(op == '-' ? NEG : OP_NOT, at);
  } else if (take('[')) {
    size_t n = arguments(']', depth);
    size_t i = emit(BUILD_ARRAY, at);
    code[i].arg = n;
  } else if (token == LITERAL || word("true") || word("false")) {
    size_t i = emit(LITERAL, at);
    code[i].value = token == LITERAL ? literal : make_bool(word("true"));
    scan();
  } else if (token == NAME) {
    Variable *v = reference();
    size_t i = emit(token == '(' ? LOAD_CALLABLE : LOAD, at);
    code[i].var = v;
  } else
    fail(line, "Ожидалось выражение");
  postfix(depth);
  while (precedence(token) >= min) {
    int op = token;
    at = line;
    scan();
    if (op == OP_AND || op == OP_OR) {
      size_t test = emit(op, at);
      expression(precedence(op) + 1, depth + 1);
      emit(CHECK_BOOL, at);
      code[test].arg = used;
    } else {
      expression(precedence(op) + 1, depth + 1);
      emit(op, at);
    }
  }
}
static void program(int depth);
static void definition(int at) {
  scan();
  identifier();
  Variable *v = variable();
  if (v->entry || builtin(v))
    fail(at, "Функция уже определена");
  scan();
  need('(');
  if (!take(')')) {
    do {
      identifier();
      Variable *param = variable();
      for (size_t j = 0; j < v->arity; j++)
        if (v->params[j] == param)
          fail(line, "Повтор параметра");
      Variable **p = realloc(v->params, (v->arity + 1) * sizeof(*p));
      if (!p)
        fail(line, "Недостаточно памяти");
      v->params = p;
      v->params[v->arity++] = param;
      scan();
    } while (take(','));
    need(')');
  }
  size_t skip = emit(JUMP, at);
  v->entry = used;
  current = v;
  program(1);
  size_t end = emit(LITERAL, at);
  code[end].value.type = NIL;
  emit(RET, at);
  current = NULL;
  code[skip].arg = used;
}
#include "packages.h"
static void program(int depth) {
  if (depth > 256)
    fail(line, "Слишком глубокая вложенность");
  if (depth)
    need('{');
  while (token != END && token != '}') {
    int at = line;
    if (word("import")) {
      if (depth || module_name)
        fail(at, "import разрешён только на верхнем уровне");
      import_module(at);
    } else if (word("fn")) {
      if (depth)
        fail(at, "Объявите функцию вне блока");
      definition(at);
    } else if (word("return")) {
      if (!current)
        fail(at, "return вне функции");
      scan();
      if (token == '}' || token == ';') {
        size_t i = emit(LITERAL, at);
        code[i].value.type = NIL;
      } else
        expression(1, 0);
      emit(RET, at);
    } else if (word("print")) {
      scan();
      size_t count = 0;
      do {
        expression(1, 0);
        count++;
      } while (take(','));
      size_t i = emit(PRINT, at);
      code[i].arg = count;
    } else if (word("repeat")) {
      scan();
      expression(1, 0);
      size_t test = emit(LOOP, at);
      program(depth + 1);
      size_t back = emit(NEXT, at);
      code[back].arg = test + 1;
      code[test].arg = used;
    } else if (word("if")) {
      scan();
      expression(1, 0);
      size_t test = emit(BRANCH, at);
      program(depth + 1);
      if (word("else")) {
        scan();
        size_t skip = emit(JUMP, at);
        code[test].arg = used;
        program(depth + 1);
        code[skip].arg = used;
      } else
        code[test].arg = used;
    } else {
      if (token != NAME || word("true") || word("false"))
        fail(line, "Ожидалось имя переменной");
      Variable *v = reference();
      if (strchr(v->name, '.') && !module_name && token != '(')
        fail(at, "Функции пакета доступны только для вызова");
      // Until we see '(' or '=', a[i] may be a callee or an assignment target.
      size_t base = emit(token == '(' ? LOAD_CALLABLE : LOAD, at);
      code[base].var = v;
      size_t indices = 0, last = base;
      while (take('[')) {
        expression(1, 0);
        need(']');
        size_t item = emit(GET_ITEM, at);
        code[item].arg = last;
        last = item;
        indices++;
      }
      if (token == '(') {
        postfix(0);
        emit(POP_VALUE, at);
      } else {
        need('=');
        // Keep only index expressions for SET_ITEM, preserving branch offsets.
        for (size_t j = last; j != base; j = code[j].arg)
          code[j].op = SKIP_SLOT;
        code[base].op = SKIP_SLOT;
        expression(1, 0);
        size_t i = emit(indices ? SET_ITEM : STORE, at);
        code[i].var = v;
        code[i].arg = indices;
      }
    }
    take(';');
  }
  if (depth)
    need('}');
  else if (token != END)
    fail(line, "Лишняя скобка }");
}
static Value execute(size_t pc, Value *locals, int calls) {
  // Each call owns its local variables and loop counters.
  Value *stack = vm_alloc((used + 1) * sizeof(Value));
  int64_t *loops = vm_alloc(256 * sizeof(*loops));
  size_t sp = 0, depth = 0;
  Value result = {.type = NIL};
  while (pc < used) {
    Instruction i = code[pc++];
    if (in_callback && !--callback_budget)
      fail(i.line, "Превышен лимит инструкций обработчика");
    switch (i.op) {
    case LITERAL:
      stack[sp++] = retain(i.value);
      break;

    case SKIP_SLOT:
      break;
    case LOAD_CALLABLE:
    case LOAD:
      stack[sp++] = load_var(i.var, locals, i.line, i.op == LOAD_CALLABLE);
      break;
    case STORE:
    case SET_ITEM: {
      Value *dest = locals ? &locals[i.var->id] : &i.var->value;
      Value val = stack[--sp];
      sp -= i.arg;
      if (i.arg && !dest->type)
        *dest = load_var(i.var, locals, i.line, false);
      set_item(dest, stack + sp, i.arg, val, i.line);
      break;
    }
    case BUILD_ARRAY: {
      Value v = array(i.arg);
      sp -= i.arg;
      for (size_t j = 0; j < i.arg; j++) {
        v.arr->items[j] = stack[sp + j];
        update_height(v.arr, stack[sp + j], i.line);
      }
      stack[sp++] = v;
      break;
    }
    case GET_ITEM: {
      Value key = stack[--sp];
      Value v = stack[--sp];
      size_t k = index_of(v, key, i.line);
      stack[sp++] = retain(v.arr->items[k]);
      drop(v);
      break;
    }
    case CALL_FN: {
      sp -= i.arg;
      stack[sp - 1] =
          call_value(stack[sp - 1].fn, stack + sp, i.arg, i.line, calls);
      break;
    }
    case RET:
      result = stack[--sp];
      pc = used;
      break;
    case POP_VALUE:
      drop(stack[--sp]);
      break;
    case OP_AND:
    case OP_OR:
      check_bool(stack[sp - 1], i.line);
      if ((i.op == OP_OR) == (stack[sp - 1].n != 0))
        pc = i.arg;
      else
        sp--;
      break;
    case CHECK_BOOL:
    case OP_NOT:
      check_bool(stack[sp - 1], i.line);
      if (i.op == OP_NOT)
        stack[sp - 1].n = !stack[sp - 1].n;
      break;
    case PRINT:
      sp -= i.arg;
      for (size_t k = 0; k < i.arg; k++) {
        if (k)
          putchar(' ');
        display(stack[sp + k]);
        drop(stack[sp + k]);
      }
      putchar('\n');
      break;
    case BRANCH:
      if (stack[--sp].type != V_BOOL)
        fail(i.line, "Условие должно давать true или false");
      if (!stack[sp].n)
        pc = i.arg;
      break;
    case JUMP:
      pc = i.arg;
      break;
    case LOOP: {
      double n = numeric(stack[--sp], i.line);
      if (!(n >= 0 && n < 0x1p63) || n != (double)(int64_t)n)
        fail(i.line, "Для repeat нужно целое неотрицательное число");
      if (!n)
        pc = i.arg;
      else
        loops[depth++] = (int64_t)n;
      break;
    }
    case NEXT:
      if (--loops[depth - 1])
        pc = i.arg;
      else
        depth--;
      break;
    case NEG:
      stack[sp - 1] = number(-numeric(stack[sp - 1], i.line));
      break;
    default: {
      Value b = stack[--sp];
      Value a = stack[--sp];
      stack[sp++] = binary(i.op, a, b, i.line);
      drop(a);
      drop(b);
    }
    }
  }
  vm_free(stack);
  vm_free(loops);
  return result;
}
#include "bundle.h"
static int run(FILE *f) {
  if (!f) {
    perror("mitq");
    return 1;
  }
  size_t cap = 8192, n = 0;
  char *src = alloc(cap + 1);
  for (;;) {
    n += fread(src + n, 1, cap - n, f);
    if (n < cap)
      break;
    cap *= 2;
    char *p = realloc(src, cap + 1);
    if (!p)
      fail(1, "Недостаточно памяти");
    src = p;
  }
  if (ferror(f)) {
    perror("mitq");
    free(src);
    return 1;
  }
  if (f != stdin)
    fclose(f);
  src[n] = 0;
  if (memchr(src, 0, n))
    fail(1, "Недопустимый нулевой байт");
  cursor = src + (n >= 3 && !memcmp(src, "\xef\xbb\xbf", 3) ? 3 : 0);
  scan();
  program(0);
  if (building)
    build_app();
  free(src);
  if (!building)
    execute(0, NULL, 0);
  for (size_t i = 0; i < used; i++)
    drop(code[i].value);
  free(code);
  while (modules) {
    Module *m = modules;
    modules = m->next;
    free(m);
  }
  free(home);
  while (vars) {
    Variable *v = vars;
    vars = v->next;
    drop(v->value);
    free(v->params);
    free(v);
  }
  return 0;
}
int main(int argc, char **argv) {
  setup_console();

#ifdef _WIN32
  int count;
  LPWSTR *args = CommandLineToArgvW(GetCommandLineW(), &count);
  if (!args || count != argc)
    return 1;
  for (int i = 1; i < count; i++)
    argv[i] = utf8(args[i]);
  LocalFree(args);
#endif
  if (argc >= 2 && !strcmp(argv[1], "build")) {
    if (argc != 3 && !(argc == 5 && !strcmp(argv[3], "-o"))) {
      fputs("mitq build main.mtq [-o output]\n", stderr);
      return 1;
    }
    building = true;
    build_output = output_name(argv[2], argc == 5 ? argv[4] : NULL);
    argv++;
    argc = 2;
  }
  if (argc >= 2 && (!strcmp(argv[1], "install") || !strcmp(argv[1], "remove") ||
                    !strcmp(argv[1], "list")))
    return package_cli(argc, argv);
  if (argc != 2 || !strcmp(argv[1], "--help")) {
    puts("mitq <file.mtq> | mitq -\nmitq build main.mtq [-o output]\nmitq "
         "install webview | mitq install "
         "<path.mtq | https://.../name.mtq>\nmitq list | mitq remove <name>");
    return argc > 2;
  }
  if (!strcmp(argv[1], "-"))
    return run(stdin);
  char *path = argv[1], *prefix = NULL;
  FILE *f = open_path(path, "rb");
  for (char *p = path; *p; p++)
    if (*p == '/' || *p == '\\')
      prefix = p;
  if (prefix) {
    size_t n = (size_t)(prefix - path) + 1;
    prefix = alloc(n + 1);
    memcpy(prefix, path, n);
    script_dir = prefix;
  }
  int rc = run(f);
  free(prefix);
  return rc;
}
