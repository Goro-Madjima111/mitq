#pragma once
// Shared by the two machine-code emitters and the prelinked runtime.
// Keep offsets stable: a call selects a particular function, never a
// dispatcher.
#ifndef MTQ_CAPACITY
#define MTQ_CAPACITY 1048576
#endif
#define MTQ_CODE_LIMIT (32u * 1024 * 1024)
#define STR1(x) #x
#define STR(x) STR1(x)
#define TEXT_TAG "MITQ-AOT-0001-RX"
#define PROGRAM_MAGIC 0x3141544dU
#define HELPERS(X)                                                             \
  X(constant)                                                                  \
  X(load) X(callee) X(store) X(array) X(index) X(call) X(result) X(discard)    \
      X(boolean) X(invert) X(print) X(branch) X(loop) X(next) X(neg) X(add)    \
          X(sub) X(mul) X(divide) X(eq) X(ne) X(lt) X(le) X(gt) X(ge) X(tick)
#define HELPER_ID(x) H_##x,
enum { HELPERS(HELPER_ID) H_count };
#undef HELPER_ID
enum {APP_CONSOLE, APP_WEBVIEW, APP_COMPILER};
typedef struct {
  uint32_t magic, kind, symbols, constants, slots, code_size;
} ProgramHeader;
typedef struct {
  uint32_t length, entry, slots, arity;
} SymbolHeader;
#if defined(__APPLE__)
#define ASM_NAME(x) "_" #x
#else
#define ASM_NAME(x) #x
#endif
