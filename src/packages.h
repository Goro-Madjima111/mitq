// Single-file MITQ modules and packages. Only function declarations are accepted.
typedef struct Module {
  struct Module *next;
  char name[65];
} Module;
static Module *modules;
static bool imported_module(const char *s) {
  for (Module *m = modules; m; m = m->next)
    if (!strcmp(m->name, s))
      return true;
  return false;
}
static bool valid_package(const char *s) {
  size_t n = strlen(s);
  if (!n || n > 64 || isdigit((unsigned char)*s))
    return false;
  for (size_t i = 0; i < n; i++)
    if (!((s[i] >= 'a' && s[i] <= 'z') || (s[i] >= '0' && s[i] <= '9') ||
          s[i] == '_'))
      return false;
  if (n == 4 && (!strncmp(s, "com", 3) || !strncmp(s, "lpt", 3)) &&
      isdigit((unsigned char)s[3]))
    return false;
  const char *reserved[] = {"nul", "con",   "prn",    "aux",    "import", "fn",
                            "if",  "else",  "return", "repeat", "and",    "or",
                            "not", "print", "true",   "false",  NULL};
  for (int i = 0; reserved[i]; i++)
    if (!strcmp(s, reserved[i]))
      return false;
  return true;
}
static char *package_path(const char *name) {
  char leaf[80];
  snprintf(leaf, sizeof leaf, "%s.mtq", name);
  return join_path(home, leaf);
}
static void parse_library(const char *name, char *source) {
  char *old_cursor = cursor, *old_start = start;
  int old_line = line, old_token = token;
  size_t old_length = length;
  Value old_literal = literal;
  module_name = name;
  line = 1;
  cursor = source;
  if (!strncmp(cursor, "\xef\xbb\xbf", 3))
    cursor += 3;
  scan();
  if (token == END)
    fail(1, "Пустая библиотека");
  while (token != END) {
    if (!word("fn"))
      fail(line, "В библиотеке разрешены только объявления fn");
    definition(line);
    take(';');
  }
  cursor = old_cursor;
  start = old_start;
  line = old_line;
  token = old_token;
  length = old_length;
  literal = old_literal;
  module_name = NULL;
}
#define MAX_PACKAGE (1024 * 1024)
static char *read_package(FILE *f, size_t *length_out) {
  char *buf = alloc(MAX_PACKAGE + 1);
  size_t n = fread(buf, 1, MAX_PACKAGE + 1, f);
  int invalid = ferror(f) || !n || n > MAX_PACKAGE || memchr(buf, 0, n);
  fclose(f);
  if (invalid) {
    free(buf);
    return NULL;
  }
  *length_out = n;
  return buf;
}
static void import_module(int at) {
  scan();
  if (token != NAME || length > 64)
    fail(at, "Ожидалось имя пакета");
  char name[65] = {0};
  memcpy(name, start, length);
  if (!valid_package(name))
    fail(at, "Недопустимое имя пакета");
  if (!imported_module(name)) {
    // A file next to the script wins over the installed package. The native
    // webview package is never shadowed by a local file.
    FILE *f = NULL;
    if (strcmp(name, "webview")) {
      char leaf[80];
      snprintf(leaf, sizeof leaf, "%s.mtq", name);
      char *file = join_path(script_dir, leaf);
      f = open_path(file, "rb");
      free(file);
    }
    if (!f) {
      init_home();
      char *file = package_path(name);
      f = open_path(file, "rb");
      free(file);
    }
    if (!f) {
      fprintf(stderr,
              "Строка %d. Модуль %s не найден рядом со скриптом и не "
              "установлен. Используйте mitq install %s\n",
              at, name, name);
      exit(1);
    }
    size_t n;
    char *buf = read_package(f, &n);
    if (!buf)
      fail(at, "Ошибка чтения пакета");
    Module *m = alloc(sizeof *m);
    strcpy(m->name, name);
    m->next = modules;
    modules = m;
    if (!strcmp(name, "webview")) {
      if (strcmp(buf, "webview 1.0.0\n"))
        fail(at, "Выполните mitq install webview");
      webview_enabled = true;
    } else
      parse_library(m->name, buf);
    free(buf);
  }
  scan();
}
static void list_entry(char *s) {
  size_t n = strlen(s);
  if (n <= 4 || strcmp(s + n - 4, ".mtq"))
    return;
  s[n - 4] = 0;
  if (valid_package(s))
    puts(!strcmp(s, "webview") ? "webview 1.0.0" : s);
}
static int list_packages(void) {
#ifdef _WIN32
  char *pattern = join_path(home, "*.mtq");
  wchar_t *w = wide(pattern);
  free(pattern);
  WIN32_FIND_DATAW data;
  HANDLE h = FindFirstFileW(w, &data);
  free(w);
  if (h != INVALID_HANDLE_VALUE) {
    do {
      char *s = utf8(data.cFileName);
      list_entry(s);
      free(s);
    } while (FindNextFileW(h, &data));
    FindClose(h);
  }
#else
  DIR *d = opendir(home);
  if (!d) {
    perror(home);
    return 1;
  }
  struct dirent *e;
  while ((e = readdir(d)))
    list_entry(e->d_name);
  closedir(d);
#endif
  return 0;
}
static int package_error(const char *s) {
  fprintf(stderr, "MITQ: %s\n", s);
  return 1;
}
static int package_cli(int argc, char **argv) {
  init_home();
  if (!strcmp(argv[1], "list") && argc == 2)
    return list_packages();
  if (argc != 3)
    return package_error("mitq install webview | mitq install <file.mtq> | "
                         "mitq remove <name> | mitq list");
  const char *source = argv[2];
  char name[65] = {0};
  if (!strcmp(argv[1], "remove")) {
    if (!valid_package(source))
      return package_error("Недопустимое имя пакета");
    char *file = package_path(source);
    int rc = unlink_path(file);
    free(file);
    if (rc)
      return package_error("Не удалось удалить пакет");
    printf("Удалён пакет %s\n", source);
    return 0;
  }
  if (strcmp(argv[1], "install"))
    return package_error("Неизвестная команда");
  char *buf = NULL;
  size_t n = 0;
  if (!strcmp(source, "webview")) {
    strcpy(name, "webview");
    buf = "webview 1.0.0\n";
    n = strlen(buf);
  } else {
    const char *leaf = source;
    for (const char *p = source; *p; p++)
      if (*p == '/' || *p == '\\')
        leaf = p + 1;
    size_t size = strlen(leaf);
    if (size <= 4 || size > 68 || strcmp(leaf + size - 4, ".mtq"))
      return package_error(
          "Укажите webview, путь или HTTPS-ссылку на файл .mtq");
    memcpy(name, leaf, size - 4);
    if (!valid_package(name) || !strcmp(name, "webview"))
      return package_error("Используйте имя из a-z, цифр и _ без начальной "
                           "цифры. webview зарезервировано");
    bool remote = !strncmp(source, "https://", 8);
    if (!remote && strstr(source, "://"))
      return package_error("Для загрузки требуется HTTPS");
    FILE *f;
    if (remote) {
#ifdef _WIN32
      const char *curl = "curl.exe";
#else
      const char *curl = "curl";
#endif
      f = payload_file();
      if (!f)
        return package_error("Ошибка создания временного файла");
      const char *args[20] = {curl,      "-q",
                              "-fsSL",   "--proto",
                              "=https",  "--proto-redir",
                              "=https",  "--max-time",
                              "45",      "--max-filesize",
                              "1048576", "--globoff"};
      size_t pos = 12;
      const char *ca = getenv("MITQ_CA_BUNDLE");
      if (ca && *ca) {
        args[pos++] = "--cacert";
        args[pos++] = ca;
      }
      args[pos++] = "--";
      args[pos++] = source;
      fflush(stdout);
#ifdef _WIN32
      int saved = _dup(1);
      if (saved < 0 || _dup2(_fileno(f), 1))
        return 1;
      int rc = launch(args);
      _dup2(saved, 1);
      _close(saved);
#else
      int saved = dup(1);
      if (saved < 0 || dup2(fileno(f), 1) < 0)
        return 1;
      int rc = launch(args);
      dup2(saved, 1);
      close(saved);
#endif
      if (rc) {
        fclose(f);
        return package_error("Ошибка загрузки через curl");
      }
      rewind(f);
    } else
      f = open_path(source, "rb");
    if (!f)
      return package_error("Не удалось открыть файл библиотеки");
    buf = read_package(f, &n);
    if (!buf)
      return package_error("Нужен текстовый файл .mtq до 1 МиБ");
    parse_library(name, buf);
  }
  char *dest = package_path(name);
  FILE *out = open_path(dest, "wbx");
  if (!out) {
    FILE *old = open_path(dest, "rb");
    size_t count = 0;
    char *prev = old ? read_package(old, &count) : NULL;
    if (!prev || count != n || memcmp(prev, buf, n))
      return package_error("Нельзя записать пакет. Для замены сначала "
                           "выполните mitq remove <name>");
    free(prev);
  } else {
    bool ok = fwrite(buf, 1, n, out) == n;
    if (fclose(out) || !ok) {
      unlink_path(dest);
      return package_error("Ошибка записи пакета");
    }
  }
  printf("Установлен %s\n", name);
  free(dest);
  if (strcmp(name, "webview"))
    free(buf);
  return 0;
}
