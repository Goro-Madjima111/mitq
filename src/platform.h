// Paths and subprocesses use UTF-8 throughout the interpreter.
#include <errno.h>
#ifdef _WIN32
#include <direct.h>
#include <process.h>
#include <sys/stat.h>
static wchar_t *wide(const char *s) {
  int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, s, -1, NULL, 0);
  if (!n)
    fail(1, "Некорректный путь");
  wchar_t *w = alloc(n * sizeof *w);
  MultiByteToWideChar(CP_UTF8, 0, s, -1, w, n);
  return w;
}
static char *utf8(const wchar_t *w) {
  int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, NULL, 0, NULL, NULL);
  char *s = alloc(n);
  WideCharToMultiByte(CP_UTF8, 0, w, -1, s, n, NULL, NULL);
  return s;
}
static FILE *open_path(const char *s, const char *mode) {
  wchar_t *w = wide(s), *m = wide(mode);
  FILE *f = _wfopen(w, m);
  free(w);
  free(m);
  return f;
}
static int unlink_path(const char *s) {
  wchar_t *w = wide(s);
  int r = _wremove(w);
  free(w);
  return r;
}
static int make_dir(const char *s) {
  wchar_t *w = wide(s);
  int r = _wmkdir(w);
  free(w);
  return r;
}
static char *get_home(void) {
  wchar_t *w = _wgetenv(L"MITQ_HOME");
  if (w && *w)
    return utf8(w);
  w = _wgetenv(L"USERPROFILE");
  if (!w)
    fail(1, "USERPROFILE не задан");
  char *base = utf8(w), *s = alloc(strlen(base) + 8);
  sprintf(s, "%s/.mitq", base);
  free(base);
  return s;
}
// Quote each argument for the Windows CRT, without invoking cmd.exe.
static wchar_t *quote_arg(const char *s) {
  wchar_t *w = wide(s), *q = alloc((2 * wcslen(w) + 3) * sizeof *q), *p = q;
  *p++ = L'"';
  for (wchar_t *t = w;;) {
    size_t n = 0;
    while (*t == L'\\') {
      n++;
      t++;
    }
    if (!*t || *t == L'"')
      n *= 2;
    while (n--)
      *p++ = L'\\';
    if (!*t)
      break;
    if (*t == L'"')
      *p++ = L'\\';
    *p++ = *t++;
  }
  *p = L'"';
  free(w);
  return q;
}
static int launch(const char **args) {
  wchar_t *av[32] = {0};
  int n = 0;
  while (args[n]) {
    if (n >= 31)
      abort();
    av[n] = quote_arg(args[n]);
    n++;
  }
  // Search PATH only, never an executable in the script directory.
  wchar_t *exe = wide(args[0]), resolved[32768] = {0};
  const wchar_t *path = _wgetenv(L"PATH");
  DWORD cap = 0;
  if (wcslen(exe) > 2 && exe[1] == L':')
    cap = GetFullPathNameW(exe,32768,resolved,NULL);
  else if(path && *path)
    cap = SearchPathW(path,exe,L".exe",32768,resolved,NULL);
  if (!cap || cap >= 32768)
    *resolved = 0;
  free(exe);
  intptr_t r =
      *resolved ? _wspawnv(_P_WAIT, resolved, (const wchar_t *const *)av) : -1;
  while (n)
    free(av[--n]);
  return (int)r;
}
#else
#include <dirent.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#define open_path fopen
#define unlink_path remove
#define make_dir(s) mkdir(s, 0700)
static char *get_home(void) {
  const char *root = getenv("MITQ_HOME"), *base = getenv("HOME");
  if (root && *root)
    base = root;
  if (!base)
    fail(1, "HOME не задан");
  char *s = alloc(strlen(base) + 8);
  sprintf(s, "%s%s", base, root && *root ? "" : "/.mitq");
  return s;
}
static int launch(const char **args) {
  pid_t child = fork();
  if (child < 0)
    return -1;
  if (!child) {
    execvp(args[0], (char *const *)args);
    _exit(127);
  }
  int status;
  while (waitpid(child, &status, 0) < 0)
    if (errno != EINTR)
      return -1;
  return WIFEXITED(status) ? WEXITSTATUS(status) : -1;
}
#endif
static char *join_path(const char *dir, const char *leaf) {
  char *s = alloc(strlen(dir) + strlen(leaf) + 2);
  sprintf(s, "%s/%s", dir, leaf);
  return s;
}
static char *home;
static void init_home(void) {
  if (home)
    return;
  home = get_home();
  if (make_dir(home) && errno != EEXIST) {
    perror(home);
    exit(1);
  }
}
static FILE *payload_file(void) {
#ifdef _WIN32
  char path[96];
  snprintf(path, sizeof path, "package-%lu-%llu.tmp", GetCurrentProcessId(),
           (unsigned long long)GetTickCount64());
  char *file = join_path(home, path);
  wchar_t *w = wide(file);
  free(file);
  int fd = _wopen(w, _O_BINARY | _O_CREAT | _O_EXCL | _O_RDWR | _O_TEMPORARY,
                  _S_IREAD | _S_IWRITE);
  free(w);
  return fd < 0 ? NULL : _fdopen(fd, "w+b");
#else
  return tmpfile();
#endif
}
