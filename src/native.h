// Only value operations and optional UI support are linked into a native
// executable. The parser, instruction stream and interpreter live in main.c.
#define MITQ_NATIVE
#include "runtime.h"
#ifndef MITQ_CONSOLE
#include "resources.h"
#endif

static Value native_number(uint64_t bits) {
  double n;
  memcpy(&n, &bits, sizeof n);
  return number(n);
}
static Value native_string(const char *bytes, size_t n) {
  Value v = string(n);
  memcpy(v.str->data, bytes, n);
  return v;
}
static void native_store(Variable *v, Value *locals, Value *keys, size_t n,
                         int at) {
  Value *dest = locals ? locals + v->id : &v->value;
  if (n && !dest->type)
    *dest = load_var(v, locals, at, false);
  set_item(dest, keys, n, keys[n], at);
}
static Value native_array(Value *items, size_t n, int at) {
  Value v = array(n);
  for (size_t j = 0; j < n; j++) {
    v.arr->items[j] = items[j];
    update_height(v.arr, items[j], at);
  }
  return v;
}
static Value native_index(Value v, Value key, int at) {
  size_t k = index_of(v, key, at);
  Value item = retain(v.arr->items[k]);
  drop(v);
  return item;
}
static int64_t native_count(Value v, int at) {
  double n = numeric(v, at);
  if (!(n >= 0 && n < 0x1p63) || n != (double)(int64_t)n)
    fail(at, "Для repeat нужно целое неотрицательное число");
  return (int64_t)n;
}
static void native_print(Value *items, size_t n) {
  for (size_t j = 0; j < n; j++) {
    if (j)
      putchar(' ');
    display(items[j]);
    drop(items[j]);
  }
  putchar('\n');
}
static void native_cleanup(void) {
  while (vars) {
    Variable *v = vars;
    vars = v->next;
    drop(v->value);
    free(v->params);
    free(v);
  }
#ifndef MITQ_CONSOLE
  free((void *)script_dir);
  free(home);
#endif
}
