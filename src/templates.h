#include "abi.h"

// The distribution embeds the target's prelinked runtime as read-only data.
// A plain C developer build can instead use sibling mitq.rt and mitqc.rt files.
#ifdef MITQ_RUNTIME
__asm__(
#ifdef _WIN32
    ".section .rdata,\"dr\"\n"
#elif defined(__APPLE__)
    ".section __TEXT,__const\n"
#else
    ".section .rodata\n"
#endif
    ".balign 8\n.globl " ASM_NAME(mitq_template) "\n" ASM_NAME(
        mitq_template) ":\n.long 2f-1f\n1:\n"
                       ".incbin \"" STR(MITQ_RUNTIME) "\"\n2:\n.text\n");
extern const unsigned char mitq_template[];
#endif
static const unsigned char *runtime_pack;
static uint32_t pack_size;
static void init_templates(void) {
#ifdef MITQ_RUNTIME
  memcpy(&pack_size, mitq_template, 4);
  runtime_pack = mitq_template + 4;
#elif defined(MITQ_TEXT)
  char *self = self_path();
#ifdef _WIN32
  char *slash = strrchr(self, '\\');
#else
  char *slash = strrchr(self, '/');
#endif
  if (!slash)
    fail(0, "Не найден путь MITQ");
  *slash = 0;
  unsigned char *all = NULL;
  for (int tool = 0; tool < 2; tool++) {
#ifdef MITQ_WEBVIEW_TEST
    char *path = join_path(self, tool ? "testview-compiler.rt" : "testview.rt");
#else
    char *path = join_path(self, tool ? "mitqc.rt" : "mitq.rt");
#endif
    FILE *in = open_path(path, "rb");
    uint32_t n = (uint32_t)file_size(in, path);
    unsigned char *pack = alloc(12 + n);
    uint32_t capacity = MTQ_CAPACITY;
    read_bytes(in, pack + 12, n);
    fclose(in);
    free(path);
    uint32_t head = 0;
    for (uint32_t i = 0; i + sizeof(TEXT_TAG) - 1 + capacity <= n; i++)
      if (!memcmp(pack + 12 + i, TEXT_TAG, sizeof(TEXT_TAG) - 1)) {
        head = i + sizeof(TEXT_TAG) - 1;
        break;
      }
    if (!head)
      fail(0, "Несовместимый шаблон MITQ");
    uint32_t tail = n - capacity - head;
    uint32_t flags = capacity | (tool ? 0x80000000u : 0);
    memcpy(pack, &flags, 4);
    memcpy(pack + 4, &head, 4);
    memcpy(pack + 8, &tail, 4);
    memmove(pack + 12 + head, pack + 12 + head + capacity, tail);
    size_t len = 12 + head + tail;
    unsigned char *next = realloc(all, pack_size + len);
    if (!next)
      fail(0, "Недостаточно памяти");
    all = next;
    memcpy(all + pack_size, pack, len);
    free(pack);
    pack_size += len;
  }
  free(self);
  runtime_pack = all;
#endif
}
