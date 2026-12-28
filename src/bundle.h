#ifndef MITQ_NATIVE
#include "resources.h"
#endif
static char *build_output;
static FILE *pending_output;
static char *output_name(const char *src, const char *out) {
  size_t n = strlen(src);
  if (n <= 4 || strcmp(src + n - 4, ".mtq") || (out && !*out))
    fail(0, "mitq build main.mtq [-o output]");
  char *name = alloc((out ? strlen(out) : n) + 5);
  if (out)
    strcpy(name, out);
  else
    memcpy(name, src, n - 4);
#ifdef _WIN32
  if (strlen(name) < 4 || _stricmp(name + strlen(name) - 4, ".exe"))
    strcat(name, ".exe");
#endif
  return name;
}
static long file_size(FILE *f, const char *path) {
  if (!f || fseek(f, 0, SEEK_END))
    bundle_error("Ошибка чтения", path);
  long n = ftell(f);
  if (n < 0 || n > (long)max_app || fseek(f, 0, SEEK_SET))
    bundle_error("Недопустимый размер файла", path);
  return n;
}
static void entry(const char *name, uint32_t size) {
  uint32_t len = (uint32_t)strlen(name);
  long pos = ftell(pending_output);
  if (++entry_count > 16384 || len > 4096 || pos < 0 ||
      (uint64_t)pos + len + (size == UINT32_MAX ? 0 : size) + 12 > max_app)
    bundle_error("Превышен лимит размера или числа файлов", name);
  write_bytes(pending_output, &len, 4);
  write_bytes(pending_output, &size, 4);
  write_bytes(pending_output, name, len);
}
static void add_file(const char *name, const char *path) {
  FILE *in = open_path(path, "rb");
  uint32_t size = (uint32_t)file_size(in, path);
  entry(name, size);
  copy_bytes(in, pending_output, size);
  fclose(in);
}
static bool asset(const char *leaf) {
  const char *dot = strrchr(leaf, '.');
  if (!dot || strlen(dot) > 8)
    return false;
  char ext[10] = {0};
  for (int i = 0; dot[i]; i++)
    ext[i] = (char)tolower((unsigned char)dot[i]);
  const char *types[] = {".html", ".htm", ".css",  ".js",   ".mjs",
                         ".svg",  ".png", ".jpg",  ".jpeg", ".webp",
                         ".gif",  ".ico", ".avif", ".woff", ".woff2",
                         ".ttf",  ".otf", ".wasm", NULL};
  for (int i = 0; types[i]; i++)
    if (!strcmp(ext, types[i]))
      return true;
  return false;
}
static void pack_dir(const char *dir, const char *rel, int depth);
static void pack_child(const char *dir, const char *rel, const char *leaf,
                       bool folder, int depth) {
  if (*leaf == '.' || (folder && !strcmp(leaf, "node_modules")))
    return;
  if (!folder && !asset(leaf))
    return;
  if (!valid_leaf(leaf))
    bundle_error("Недопустимое имя ресурса", leaf);
  char *path = join_path(dir, leaf), *name = join_path(rel, leaf);
  if (folder) {
    entry(name, UINT32_MAX);
    pack_dir(path, name, depth + 1);
  } else
    add_file(name, path);
  free(path);
  free(name);
}
static void pack_dir(const char *dir, const char *rel, int depth) {
  if (depth > 32)
    bundle_error("Слишком глубокая вложенность", dir);
#ifdef _WIN32
  char *glob = join_path(dir, "*");
  wchar_t *pattern = wide(glob);
  WIN32_FIND_DATAW data;
  HANDLE h = FindFirstFileW(pattern, &data);
  free(pattern);
  free(glob);
  if (h == INVALID_HANDLE_VALUE) {
    if (GetLastError() == ERROR_FILE_NOT_FOUND)
      return;
    bundle_error("Не удалось открыть каталог", dir);
  }
  do {
    if (data.dwFileAttributes &
        (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_HIDDEN))
      continue;
    char *leaf = utf8(data.cFileName);
    pack_child(dir, rel, leaf,
               (data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0, depth);
    free(leaf);
  } while (FindNextFileW(h, &data));
  if (GetLastError() != ERROR_NO_MORE_FILES)
    bundle_error("Ошибка чтения каталога", dir);
  FindClose(h);
#else
  DIR *d = opendir(dir);
  if (!d)
    bundle_error("Не удалось открыть каталог", dir);
  struct dirent *de;
  while ((errno = 0, (de = readdir(d)))) {
    if (de->d_name[0] == '.')
      continue;
    char *path = join_path(dir, de->d_name);
    struct stat st;
    if (lstat(path, &st))
      bundle_error("Ошибка чтения", path);
    free(path);
    if (S_ISDIR(st.st_mode) || S_ISREG(st.st_mode))
      pack_child(dir, rel, de->d_name, S_ISDIR(st.st_mode), depth);
  }
  if (errno)
    bundle_error("Ошибка чтения каталога", dir);
  closedir(d);
#endif
}

static bool partial;
static void discard_partial(void) {
  if (pending_output)
    fclose(pending_output);
  if (partial)
    unlink_path(build_output);
}
#include "templates.h"
static long begin_image(Text *binary_image, Text *meta, unsigned kind) {
  char *self = self_path();
  unsigned char *image = (unsigned char *)binary_image->data;
  pending_output = new_file(build_output);
  if (!pending_output)
    bundle_error("Не удалось создать файл. Проверьте права или выберите другое "
                 "имя через -o",
                 build_output);
  partial = true;
  atexit(discard_partial);
  write_bytes(pending_output, image, binary_image->len);
  write_bytes(pending_output, meta->data, meta->len);

  if (ftell(pending_output) < 0 || ftell(pending_output) > (long)max_app)
    fail(0, "Превышен размер приложения");
  if (kind == APP_WEBVIEW) {
    entry("ui", UINT32_MAX);
#ifdef _WIN32
    char *slash = strrchr(self, '\\');
    if (!slash)
      fail(0, "Не найден путь MITQ");
    *slash = 0;
    const char *loader[] = {"WebView2Loader.dll", "WebView2-LICENSE.txt",
                            "WebView2-NOTICE.txt", NULL};
    for (int i = 0; loader[i]; i++) {
      char *path = join_path(self, loader[i]);
      add_file(loader[i], path);
      free(path);
    }
#endif
    pack_dir(script_dir, "ui", 0);
    uint32_t end = 0;
    write_bytes(pending_output, &end, 4);
  }
  free(self);
  long length = ftell(pending_output);
  if (length < 0 || length > (long)max_app)
    fail(0, "Превышен размер приложения");
  return length;
}
static void finish_image(Text *header, Text *tail) {
  if (tail->len)
    write_bytes(pending_output, tail->data, tail->len);
  long length = ftell(pending_output);
  if (length < 0 || length > (long)max_app || header->len > (size_t)length)
    fail(0, "Invalid output size");
  if (header->len) {
    if (fseek(pending_output, 0, SEEK_SET))
      fail(0, "Output seek failed");
    write_bytes(pending_output, header->data, header->len);
  }

  int err = fclose(pending_output);
  pending_output = NULL;
  if (err)
    fail(0, "Ошибка записи приложения");
#ifndef _WIN32
  if (chmod(build_output, 0755))
    bundle_error("Ошибка chmod", build_output);
#ifdef __APPLE__
  const char *args[] = {"/usr/bin/codesign", "--force", "--sign", "-", "--",
                        build_output,        NULL};
  if (launch(args))
    bundle_error("Ошибка подписи приложения", build_output);
#endif
#endif
  partial = false;
  printf("Built %s\n", build_output);
  free(build_output);
  build_output = NULL;
}
