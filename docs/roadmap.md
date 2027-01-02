# MITQ roadmap

[Русский](roadmap.ru.md) · [Language guide](guide.md)

**Next up is 3.1, diagnostics.** Strict static type checking is available.

**MITQ aims to take a developer from a single file to a desktop app and API with shared data rules.** Use one task application to measure manual edits, errors caught before execution and time to a working build when changing a field. [Blood comparison, baseline and methodology](blood.md).

Checked items are available. Open items are proposals. Claims of an advantage require reproducible measurements on the same workload.

## What already exists

- [x] Variables, numbers, UTF-8 strings, booleans, arithmetic and comparisons.
- [x] `if / else if / else` conditions, `repeat`, `while` and `for` loops, logical operators with short-circuit evaluation.
- [x] Functions, recursion, passing functions as values, arrays, dictionaries and indexes.
- [x] Console input and output, module import and package installation.
- [x] Interpreter, direct compilation, compiler self-hosting and garbage collector.
- [x] `webview`, `http`, `auth` and `db` packages, desktop application and API examples.

Current behavior is described in the [guide](guide.md), the [MITQ Native documentation](native.md) and the [server example](../examples/backend/README.md).

## 1. Control flow and operators

- [x] **1.1.** Add `while` with a boolean condition before each iteration. [Task server](../examples/backend/main.mtq)
- [x] **1.2.** Add `break` and `continue` for the nearest loop, including `repeat`. [Example](../examples/loops.mtq)
- [x] **1.3.** Iterate over arrays and integer ranges with `for`, including negative steps. [Example](../examples/loops.mtq) · [Guide](guide.md#conditions-and-loops)
- [x] **1.4.** Support `else if`, remainder and compound assignments with single evaluation of each index. [Example](../examples/operators.mtq)

The tests for loops, branches and operators are included in the [interpreter and native build tests](../tests/test.mjs) and the [self-hosting and garbage collector check](../tests/freestanding.mjs).

## 2. Data types, collections and functions

- [x] **2.1.** Ordered string-key dictionaries with reads, writes, removal, iteration and missing-key handling. For missing keys, `has` and `getOr` are available. [Example](../examples/dictionaries.mtq) · [Rules](guide.md#dictionaries) · [Tests](../tests/test.mjs)
- [x] **2.2.** `null`, type inspection and explicit number and string conversions. [Example](../examples/types.mtq) · [Rules and differences from zero and the empty string](guide.md#types-and-conversions) · [Tests](../tests/test.mjs)
- [x] **2.3.** Slice, search, replace, split, join, concatenate and remove. Count Unicode code points separately from UTF-8 bytes. [Reference](guide.md#strings-and-arrays) · [Example](../examples/sequences.mtq) · [Tests](../tests/test.mjs)
- [x] **2.4. Default parameters, anonymous functions and closures.** All three features have interpreter and native tests.
  - [x] **2.4.1.** Trailing defaults evaluate at call time, left to right, only for missing arguments. Explicit `null` is preserved. [Rules](guide.md#default-parameters) · [Example](../examples/defaults.mtq) · [Tests](../tests/test.mjs)
  - [x] **2.4.2.** Pass and return anonymous functions, store them in collections and call them from modules. Errors report the line in the body. [Rules](guide.md#anonymous-functions) · [Example](../examples/anonymous.mtq) · [Tests](../tests/freestanding.mjs)
  - [x] **2.4.3.** Lexical closures. Tests cover independent counters, shared state, nested closures and garbage collection after scope exit. [Rules](guide.md#lexical-closures) · [Example](../examples/closures.mtq) · [Tests](../tests/freestanding.mjs)
- [x] **2.5. Optional types.** Small scripts continue to work without annotations.
  - [x] **2.5.1.** Parameter and return types. Checks on call and return, `any`, `null`, the `?` suffix, defaults, closures, modules and WebView. [Rules](guide.md#optional-function-types) · [Example](../examples/annotations.mtq) · [Tests](../tests/test.mjs)
  - [x] **2.5.2.** Records with named fields, type checks on construction and update, nested values and module support. [Rules](guide.md#records) · [Example](../examples/records.mtq) · [Tests](../tests/test.mjs)
  - [x] **2.5.3.** Variants with typed data, exhaustive `match` expressions and statements, arm-local bindings and `_`. [Rules](guide.md#variants-and-match) · [Example](../examples/variants.mtq) · [Tests](../tests/test.mjs)
  - [x] **2.5.4.** Strict checks for fields, types and unhandled `null`. Runtime guards remain active. [Rules](guide.md#strict-static-type-checking) · [Example](../examples/strict.mtq) · [Tests](../tests/strict.mjs)

## 3. Errors and standard library

- [ ] **3.1. Diagnostics.** Share error codes, file, line, column, source highlights and call stacks. Test an imported module with Armenian characters and emoji. Editor and terminal should point to the same expression.
- [ ] **3.2. Error handling.** Distinguish success, missing values and errors. Let callers recover or propagate a failure. A malformed input line should not stop the next line from being processed. Release an open resource exactly once.
- [ ] **3.3. System operations.** Files, directories, paths, arguments, environment and exit status. Add a UTF-8 command-line filter and compare output on Windows and Unix.
- [ ] **3.4. Numbers and time.** Math, dates, clocks and random values. Tests use substitute clocks and reproducible seeds.
- [ ] **3.5. Standalone JSON.** Support nested objects, arrays, `null` and errors with locations. Round-trip data without HTTP and compare shared fixtures against `http.json`.
- [ ] **3.6. Schema validation.** Describe required fields, accepted values and ranges once. Distinguish missing fields, `null` and an empty task title. Return the failing path, such as `tasks[2].title`.

## 4. Tools and release criteria

Work on 4.1 can start after 3.1. Collect baseline data for 4.5 before optimizing. Otherwise follow the order below. Command names are proposals.

- [ ] **4.1. `mitq check` and `mitq fmt`.** `mitq check` already checks without executing or creating application files and reports the first error as text. Add JSON diagnostics and an idempotent formatter.
- [ ] **4.2. `mitq test`.** Start with assertions, filters and CI exit codes. Then add substitute files and clocks, generated inputs and replay of saved failures. Compare interpreted and compiled programs.
- [ ] **4.3. Incremental checking.** Cache by module and dependency. Compare warm and clean results after changing a signature, deleting or renaming a file and fixing a broken edit. Record both timings.
- [ ] **4.4. Language server.** Reuse the analyzer from 4.1. Preserve completion and definition lookup. Add diagnostics, references, renaming and fixes. A cross-module rename leaves a shadowing local, a comment and a string untouched.
- [ ] **4.5. Performance.** Establish a baseline using the [measurement protocol](blood.md#measuring-progress). For 10,000 appends to an unaliased array, target less than 1 MiB of existing references copied, down from 399,960,000 bytes in `f9f73be`. Check scaling from 1,000 to 100,000, previous copies and active iterators. Publish elapsed time and peak memory as well.
- [ ] **4.6. Reproducible projects.** Add a manifest, pinned compiler and dependency versions, content verification and offline installation from cache. Two clean builds on the same platform match. Reject altered dependencies with an actionable error.
- [ ] **4.7. Release checks.** Run a CLI utility, desktop app and API on Windows x64, Linux x64/ARM64 and macOS Intel/Apple Silicon. Report structure-only checks separately. Check self-hosting, existing examples, long-running GC and matching output across execution modes.

## 5. Applications and ecosystem

- [x] **MITQ Database** supports SQLite and PostgreSQL, parameters and transactions. [Notes API](../examples/database/README.md) · [Tests](../tests/native-db.mjs)
- [x] **MITQ Tasks** stores users, roles, session versions and tasks in SQL and migrates legacy JSON data. [Setup](../examples/backend/README.md) · [Tests](../tests/native-http.mjs)
- [ ] **5.1. Concurrent tasks.** Task groups, timeouts, cancellation, channels and load limits. No child task survives scope exit. A slow request does not stall a fast one. Test cancellation with a controlled clock.
- [ ] **5.2. Web applications.** Routes, path parameters, handlers, body validation and error responses. Generate OpenAPI and a client from the schema in 3.6. Migrate the task API while retaining role checks and tests for both SQL drivers.
- [ ] **5.3. Shared desktop and API model.** After 5.2, support dictionaries and validated calls in the WebView bridge. One task screen works with local SQLite or a PostgreSQL server over HTTP. Compare data, errors and old client behavior after schema changes. Avoid duplicating validation rules in JS. Keep authorization on the server.
- [ ] **5.4. UI development.** Components, state, events and UI reload that preserves form data. Test keyboard interaction, scaling and duplicate subscriptions.
- [ ] **5.5. Distribution.** A versioned registry, project templates and server deployment. Test deployment from pinned dependencies and rollback on a staging server.
- [ ] **5.6. Other platforms.** Start with WebAssembly, JS interop and matching pure function tests. Then prototype Android and iOS with separate device tests.

## Tracking progress

Each change needs an example, success and failure tests, comparison across execution modes and updates to the [Russian](guide.ru.md) and [English](guide.md) guides. Update the [extension](../editor/mitq) for syntax changes and check [self-hosting](selfhost.md) for compiler changes. After verification, mark `[x]` in both roadmaps, link the evidence and update the next action. Keep partial work open.
