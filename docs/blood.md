# MITQ and Blood

[Русский](blood.ru.md) · English · [MITQ roadmap](roadmap.md)

This comparison uses MITQ `f9f73be` and [Blood `085583b`](https://github.com/anomalyco/blood/tree/085583b6b60765448adbbefc3989180af1dfdfab) from `dev`. It covers documentation, source and test cases. Blood was not run. Its authors describe the project as early pre-alpha and do not guarantee backward compatibility before 1.0. Their timing figures come from their own workloads and machines. There are no head-to-head performance results here.

## Choosing a tool today

MITQ already has working examples for short scripts, desktop apps that reuse an HTML interface and small APIs with password login. It offers a direct path from a script to an executable. Blood currently has more built-in support for compile-time validation, concurrent work with cancellation and WebAssembly.

| Question | Blood at this revision | MITQ at this revision |
|---|---|---|
| When are mistakes caught? | [Types and pattern matching](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/language.md), [explicit errors and dependencies](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/effects.md). The compiler checks handling of declared failures. | [Dynamic values, `type` and `null`](guide.md#types-and-conversions). Direct access to a missing key fails at runtime. |
| How is memory managed? | [Compile-time ownership](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/ownership.md) including [tests for captured data](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/compiler/own/element_ownership_tests.blood). | [Automatic garbage collection](../compiler/native/gc.mtq). Updating a collection preserves previous copies. The cost of updates needs attention. |
| How quickly can I get feedback? | [Incremental checks](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/README.md) and [comparisons with clean builds after edits](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/compiler/drive/build/incremental_diff_tests.blood). The [language server](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/editors/README.md) reports diagnostics. Completion, rename and references are still missing from that server at this revision. | The [extension](../editor/mitq/extension.js) offers imported module completions and definition lookup. Editor and CLI diagnostics need a shared analyzer. |
| How do I test behavior? | [Generated inputs, replay, substitute clocks and file systems](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/testing.md). | The Node.js suites compare [interpreted and compiled output](../tests/test.mjs) and verify [self-hosting and GC](../tests/freestanding.mjs). Application developers still need a native test command. |
| What supports backend development? | [Routing and generated APIs](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/http.md), [router tests](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/pkg/http/router_tests.blood), [cancellable tasks](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/concurrency.md) and [SQL](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/pkg/sql/README.md). | The [task server](../examples/backend/main.mtq) implements registration, JWT, roles, SQLite and PostgreSQL. It dispatches routes manually and processes requests sequentially. |
| How do I build a desktop UI? | A [native UI library](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/pkg/ui/README.md) with platform-specific requirements. | [WebView](bridge.md) uses the system engine, HTML, CSS and JS. The local bridge supports simple values and arrays. Dictionaries require a protocol extension. |
| How do I ship a binary? | [Build targets](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/targets.md) include WebAssembly. Windows x64 is experimental. [Setup](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/README.md) lists Clang on Linux and macOS. [Packages](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/docs/guide/packages.md) support a lockfile. | The [compiler](build.md) writes PE, ELF and Mach-O directly. A prebuilt MITQ executable can compile an application. WebView and databases need system components. The [package manager](packages.md) still needs a project lockfile. |

## Improvements worth testing

**Keep small scripts simple.** This code was checked on Windows in the interpreter and after `mitq build`. Both options print `Ship MITQ false`.

```mitq
fn addTask(tasks, title) {
    return append(tasks, {"title": title, "done": false})
}
tasks = addTask([], "Ship MITQ")
print tasks[0]["title"], tasks[0]["done"]
```

**Make array growth cheaper.** Each call to [`extend`](../compiler/native/kernel.mtq) copies `8 × n` bytes of references. Appending 10,000 items one by one to an empty array copies `8 × (0 + … + 9999) = 399,960,000` bytes in total. This is a calculation from the source. Peak memory and elapsed time require separate measurements. Test a capacity-growing buffer that preserves earlier versions when copies exist. Include an `old = items` alias and an active iterator in the tests.

**Use one task model across the application.** Blood already generates HTTP code. The MITQ proposal connects a field definition to editor feedback, input validation, local WebView calls, HTTP clients and compatibility checks between an old client and a new server. A control change is to add a required field. The tool must point out incompatible places before release, and the local and network versions must reject invalid data in the same way. Authorization stays on the server.

## Measuring progress

Use the same specification and inputs. Verify results before measuring. Record source revisions, compiler versions, OS, processor and build options. For each implementation, measure separately a clean build, a repeated check after one function changes, process startup, execution time and peak memory. Report HTTP concurrency, error rates and p95 latency. Publish raw results, medians and variation. Mark incompatible behaviors as incomparable. The [Blood benchmark harness](https://github.com/anomalyco/blood/blob/085583b6b60765448adbbefc3989180af1dfdfab/bench/README.md) illustrates how to organize comparisons.

Start with array growth, multilingual text search, parsing one JSON dataset and a matching HTTP route. For developer convenience, separately measure manual edits required to change one task field and the time to a first working build on a clean machine. MITQ aims to reduce setup and edits while preserving correctness.
