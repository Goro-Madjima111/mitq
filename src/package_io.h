static char *package_path(const char *name) {
  char leaf[80];
  snprintf(leaf, sizeof leaf, "%s.mtq", name);
  return join_path(home, leaf);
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
static int save_package(const char *, char *, size_t);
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
    strcpy(install_name, name);
    install_data = buf;
    install_length = n;
    return 0;
  }
  return save_package(name, buf, n);
}
static int save_package(const char *name, char *buf, size_t n) {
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
