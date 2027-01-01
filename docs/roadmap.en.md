# MITQ roadmap

[Русский](roadmap.md) · [Language guide](guide.en.md)

**Next up is 2.4, default parameters, anonymous functions and closures.** The priority is the core language and standard library before larger ecosystem projects.

## 1. Control flow and operators

- [x] 1.1. Add `while` with a boolean condition before each iteration.
- [x] 1.2. Add `break` and `continue` for the nearest loop, including `repeat`.
- [x] 1.3. Iterate over arrays and integer ranges with `for`, including negative steps. [Example](../examples/loops.mtq)
- [x] 1.4. Support `else if`, remainder and compound assignments with single evaluation of each index. [Example](../examples/operators.mtq)

## 2. Data types, collections and functions

- [x] 2.1. Ordered string-key dictionaries with reads, writes, removal, iteration and missing-key handling. [Example](../examples/dictionaries.mtq)
- [x] 2.2. `null`, type inspection and explicit number and string conversions. [Example](../examples/types.mtq)
- [x] 2.3. Slice, search, replace, split, join, concatenate and remove. Count Unicode code points separately from UTF-8 bytes. [Reference](guide.en.md#strings-and-arrays) · [Example](../examples/sequences.mtq)
- [ ] 2.4. Default parameters, anonymous functions and closures. Test captured values across garbage collections.

## 3. Errors and standard library

- [ ] Report the file, line, column and call stack, including imported modules.
- [ ] Define recoverable errors for input and file operations.
- [ ] Support files, directories, paths, command-line arguments, environment variables and exit codes.
- [ ] Add math, date, time and random number functions.
- [ ] Provide standalone JSON support for nested objects, arrays and `null`.

## 4. Tools and release checks

- [ ] Add CLI commands for syntax checking, formatting and running tests.
- [ ] Keep working examples of a file utility, a desktop app and an API.
- [ ] Compare interpreter and executable results on all five targets. Record any targets checked only by inspecting binary structure.
- [ ] Verify self-hosting, existing examples and long-running garbage collection.

## 5. Ecosystem

- [x] MITQ Database supports SQLite and PostgreSQL, parameters and transactions.
- [x] MITQ Tasks stores accounts, roles, sessions and tasks in SQL and migrates legacy JSON data.
- [ ] Explore asynchronous work, a web framework, UI components, a versioned registry, deployment tools, WebAssembly and mobile targets.

For each feature, add an example, success and failure tests, and interpreter versus native comparisons. Update both language guides and editor support. Check compiler reproducibility when the compiler changes.
