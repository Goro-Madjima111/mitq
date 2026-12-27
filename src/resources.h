// Native launcher + length-prefixed entries. The offset lives in a data
// section so macOS can append a new code signature after the archive.
#ifdef __APPLE__
#include <mach-o/dyld.h>
#include <mach-o/loader.h>
#endif
static volatile struct {
  unsigned char tag[16];
  uint32_t offset;
} app_marker = {{0x4d, 0x49, 0x54, 0x51, 0x19, 0x82, 0xda, 0xbb, 0x54, 0x98,
                 0xaa, 0x76, 0x92, 0xb1, 0x23, 0x07},
                0};
static unsigned entry_count;
static const uint32_t max_app = 512u * 1024 * 1024;
static _Noreturn void bundle_error(const char *msg, const char *path) {
  fprintf(stderr, "MITQ: %s (%s)\n", msg, path);
  exit(1);
}
static char *self_path(void) {
#ifdef _WIN32
  wchar_t path[32768];
  DWORD n = GetModuleFileNameW(NULL, path, 32768);
  if (n && n < 32768)
    return utf8(path);
#elif defined(__APPLE__)
  uint32_t size = 0;
  _NSGetExecutablePath(NULL, &size);
  char *path = alloc(size);
  if (!_NSGetExecutablePath(path, &size))
    return path;
#else
  char *path = alloc(4097);
  ssize_t n = readlink("/proc/self/exe", path, 4096);
  if (n > 0 && n < 4096)
    return path;
#endif
  fail(0, "Не найден исполняемый файл MITQ");
}
static void write_bytes(FILE *out, const void *data, size_t n) {
  if (fwrite(data, 1, n, out) != n)
    fail(0, "Ошибка записи приложения");
}
static void read_bytes(FILE *in, void *data, size_t n) {
  if (fread(data, 1, n, in) != n)
    fail(0, "Повреждённый файл приложения");
}
static void copy_bytes(FILE *in, FILE *out, uint32_t n) {
  unsigned char buf[32768];
  while (n) {
    size_t k = n > sizeof buf ? sizeof buf : n;
    read_bytes(in, buf, k);
    write_bytes(out, buf, k);
    n -= k;
  }
}
static bool valid_leaf(const char *s) {
  if (!*s || *s == '.' || strpbrk(s, "\\/:") || strlen(s) > 255)
    return false;
  size_t n = strlen(s);
  return s[n - 1] != '.' && s[n - 1] != ' ';
}
static FILE *new_file(const char *path) {
#ifdef _WIN32
  wchar_t *w = wide(path);
  int fd = _wopen(w, _O_BINARY | _O_CREAT | _O_EXCL | _O_WRONLY,
                  _S_IREAD | _S_IWRITE);
  free(w);
  return fd < 0 ? NULL : _fdopen(fd, "wb");
#else
  return fopen(path, "wbx");
#endif
}
// Only clean up paths we created. Never recursively remove an arbitrary tree.
typedef struct Extracted {
  struct Extracted *next;
  char *path;
  bool directory;
} Extracted;
static Extracted *extracted;
static void remember_file(char *path, bool directory) {
  Extracted *item = alloc(sizeof *item);
  *item = (Extracted){extracted, path, directory};
  extracted = item;
}
static void cleanup_bundle(void) {
#ifdef _WIN32
  if (dll)
    FreeLibrary(dll);
#endif
  while (extracted) {
    Extracted *item = extracted;
    extracted = item->next;
    if (item->directory) {
#ifdef _WIN32
      wchar_t *path = wide(item->path);
      _wrmdir(path);
      free(path);
#else
      rmdir(item->path);
#endif
    } else
      unlink_path(item->path);
    free(item->path);
    free(item);
  }
}
static char *temp_app(void) {
#ifdef _WIN32
  wchar_t path[32768];
  DWORD n = GetTempPathW(32768, path);
  GUID id;
  if (!n || n > 32700 || FAILED(CoCreateGuid(&id)) ||
      !StringFromGUID2(&id, path + n, 40))
    fail(0, "Ошибка временного пути");
  char *dir = utf8(path);
  if (make_dir(dir))
    bundle_error("Ошибка временной папки", dir);
#else
  const char *base = getenv("TMPDIR");
  char *dir = join_path(base && *base == '/' ? base : "/tmp", "mitq-XXXXXX");
  if (!mkdtemp(dir))
    bundle_error("Ошибка временной папки", dir);
#endif
  return dir;
}
#ifdef MITQ_NATIVE
static void unpack_assets(void) {
  char *self = self_path();
  FILE *in = open_path(self, "rb");
  if (!in || fseek(in, app_marker.offset, SEEK_SET))
    bundle_error("Ошибка чтения", self);
  free(self);
  bundle_dir = temp_app();
  remember_file(bundle_dir, true);
  atexit(cleanup_bundle);
  uint64_t total = app_marker.offset;
  for (;;) {
    uint32_t len, size;
    read_bytes(in, &len, 4);
    if (!len)
      break;
    read_bytes(in, &size, 4);
    bool folder = size == UINT32_MAX;
    total += 8 + len + (folder ? 0ULL : size);
    if (++entry_count > 16384 || len > 4096 || total > max_app)
      fail(0, "Повреждённый архив приложения");
    char name[4097];
    read_bytes(in, name, len);
    name[len] = 0;
    if (memchr(name, 0, len))
      fail(0, "Недопустимый путь");
    for (char *s = name;;) {
      char *p = strchr(s, '/');
      if (p)
        *p = 0;
      if (!valid_leaf(s))
        fail(0, "Недопустимый путь");
      if (!p)
        break;
      *p = '/';
      s = p + 1;
    }
    char *path = join_path(bundle_dir, name);
    if (folder) {
      if (make_dir(path))
        bundle_error("Ошибка создания каталога", path);
      remember_file(path, true);
    } else {
      FILE *out = new_file(path);
      if (!out)
        bundle_error("Ошибка создания файла", path);
      remember_file(path, false);
      copy_bytes(in, out, size);
      if (fclose(out))
        bundle_error("Ошибка записи", path);
    }
  }
  fclose(in);
  script_dir = join_path(bundle_dir, "ui");
}
#endif
