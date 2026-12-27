// Callback temporaries cannot escape the local frame. Link only their
// allocations so a language error can discard unfinished frames without killing
// the GUI.
#include <setjmp.h>
typedef union Block Block;
union Block {
  max_align_t alignment;
  struct {
    Block *prev, *next;
    size_t size;
  } link;
};
static Block *scratch;
static size_t scratch_bytes;
static bool in_callback;
static jmp_buf recovery;
static char callback_error[512];
static void *vm_alloc(size_t n) {
  if (!in_callback)
    return alloc(n);
  if (n > 64 * 1024 * 1024 - scratch_bytes)
    fail(0, "MITQ callback memory limit");
  Block *b = alloc(sizeof *b + n);
  b->link.size = n;
  scratch_bytes += n;
  b->link.next = scratch;
  if (scratch)
    scratch->link.prev = b;
  scratch = b;
  return b + 1;
}
static void vm_free(void *p) {
  if (!in_callback) {
    free(p);
    return;
  }
  Block *b = (Block *)p - 1;
  if (b->link.next)
    b->link.next->link.prev = b->link.prev;
  if (b->link.prev)
    b->link.prev->link.next = b->link.next;
  else
    scratch = b->link.next;
  scratch_bytes -= b->link.size;
  free(b);
}
static void clear_scratch(void) {
  while (scratch)
    vm_free(scratch + 1);
  in_callback = false;
}
