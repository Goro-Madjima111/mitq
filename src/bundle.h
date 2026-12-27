#include "resources.h"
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
#ifdef __APPLE__
// Keep __LINKEDIT at EOF and the original signature last until codesign
// replaces it. A plain overlay after LC_CODE_SIGNATURE is not signable.
static void finish_macho(unsigned char *image, uint32_t size) {
  struct mach_header_64 *header = (void *)image;
  if (size < sizeof *header || header->magic != MH_MAGIC_64 ||
      header->sizeofcmds > size - sizeof *header)
    fail(0, "Expected a thin 64-bit Mach-O launcher");
  struct segment_command_64 *link = NULL;
  struct linkedit_data_command *sig = NULL;
  size_t pos = sizeof *header;
  for (uint32_t i = 0; i < header->ncmds; i++) {
    struct load_command *cmd = (void *)(image + pos);
    if (pos + sizeof *cmd > size || cmd->cmdsize < sizeof *cmd ||
        cmd->cmdsize > size - pos)
      fail(0, "Invalid Mach-O load command");
    if (cmd->cmd == LC_SEGMENT_64 && cmd->cmdsize >= sizeof *link) {
      struct segment_command_64 *seg = (void *)cmd;
      if (!strncmp(seg->segname, "__LINKEDIT", 16))
        link = seg;
    }
    if (cmd->cmd == LC_CODE_SIGNATURE && cmd->cmdsize >= sizeof *sig)
      sig = (void *)cmd;
    pos += cmd->cmdsize;
  }
  long end = ftell(pending_output);
  if (!link || end < 0 || link->fileoff >= size)
    fail(0, "Invalid Mach-O layout");
  unsigned char zeros[16] = {0};
  size_t pad = (16 - end % 16) % 16;
  write_bytes(pending_output, zeros, pad);
  end += pad;
  if (sig) {
    if ((uint64_t)sig->dataoff + sig->datasize > size)
      fail(0, "Invalid Mach-O signature");
    write_bytes(pending_output, image + sig->dataoff, sig->datasize);
    sig->dataoff = (uint32_t)end;
    end += sig->datasize;
  }
  link->filesize = (uint64_t)end - link->fileoff;
  link->vmsize = (link->filesize + 16383) & ~(uint64_t)16383;
  if (fseek(pending_output, 0, SEEK_SET))
    fail(0, "Mach-O seek failed");
  write_bytes(pending_output, image, sizeof *header + header->sizeofcmds);
}
#endif
#ifdef _WIN32
// Window-only programs should not open a second, empty console.
static void configure_pe(unsigned char *image, uint32_t size) {
  if (!webview_enabled)
    return;
  for (size_t i = 0; i < used; i++)
    if (code[i].op == PRINT)
      return;
  for (Variable *v = vars; v; v = v->next)
    if (!strcmp(v->name, "input"))
      return;
  IMAGE_DOS_HEADER *dos = (void *)image;
  if (size < sizeof *dos || dos->e_magic != IMAGE_DOS_SIGNATURE ||
      dos->e_lfanew < 0 ||
      (uint64_t)dos->e_lfanew + sizeof(IMAGE_NT_HEADERS) > size)
    fail(0, "Invalid PE header");
  IMAGE_NT_HEADERS *pe = (void *)(image + dos->e_lfanew);
  if (pe->Signature != IMAGE_NT_SIGNATURE)
    fail(0, "Invalid PE signature");
  pe->OptionalHeader.Subsystem = IMAGE_SUBSYSTEM_WINDOWS_GUI;
  pe->OptionalHeader.CheckSum = 0;
}
#endif
#include "compiler.h"
static void build_app(void) {
  char *binary = compile_native();
  char *self = self_path();
  FILE *in = open_path(binary, "rb");
  uint32_t size = (uint32_t)file_size(in, binary);
  unsigned char *image = alloc(size);
  read_bytes(in, image, size);
  fclose(in);
  if (webview_enabled) {
    size_t found = 0;
    for (size_t i = 0; i + sizeof app_marker <= size; i++) {
      if (image[i] != 'M')
        continue;
      int j = 0;
      while (j < 16 && image[i + j] == app_marker.tag[j])
        j++;
      if (j == 16) {
        memcpy(image + i + 16, &size, 4);
        found++;
      }
    }
    if (found != 1)
      fail(0, "Не найден уникальный заголовок MITQ");
#ifdef _WIN32
    configure_pe(image, size);
#endif
  }
  pending_output = new_file(build_output);
  if (!pending_output)
    bundle_error("Не удалось создать файл. Проверьте права или выберите другое "
                 "имя через -o",
                 build_output);
  partial = true;
  atexit(discard_partial);
  write_bytes(pending_output, image, size);
  if (webview_enabled) {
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
#ifdef __APPLE__
    finish_macho(image, size);
#endif
  }
  free(self);
  free(image);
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
  if (webview_enabled && launch(args))
    bundle_error("Ошибка подписи приложения", build_output);
#endif
#endif
  partial = false;
  printf("Built %s\n", build_output);
  free(build_output);
}
