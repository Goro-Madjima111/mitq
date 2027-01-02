# MITQ

[Русский](README.md) · English

![MITQ](brand/mitq.svg)

MITQ takes its name from the Armenian word «միտք», meaning “thought”. Use it for command-line tools, desktop applications and HTTP APIs. You can run a script directly or build a standalone native executable. The default compiler, package manager and garbage collector are written in MITQ.

[Language guide](docs/guide.en.md) · [Native distribution](docs/native.en.md) · [Roadmap](docs/roadmap.en.md) · [Examples](examples) · [VS Code and Cursor extension](editor/mitq.vsix)

## Start from the repository

Open a terminal in the project root. If you downloaded the smaller [MITQ Native archive](MITQ-native.zip), use [its layout](docs/native.en.md) instead.

| System | Run the example |
|---|---|
| Windows x64, PowerShell | `.\dist\mitq.exe examples\sequences.mtq` |
| Linux x64 | `./dist/mitq-linux-amd64 examples/sequences.mtq` |
| Linux ARM64 | `./dist/mitq-linux-arm64 examples/sequences.mtq` |
| macOS Intel | `./dist/mitq-darwin-amd64 examples/sequences.mtq` |
| macOS Apple Silicon | `./dist/mitq-darwin-arm64 examples/sequences.mtq` |

On Unix, check `uname -m` and grant execute permission, for example `chmod +x dist/mitq-linux-amd64`. macOS builds are experimental.

To run `mitq` by name on Windows, run `.\install.ps1` once and ensure `%USERPROFILE%\.local\bin` is on PATH. The launcher points at this checkout. Rerun the installer if you move it. On Linux or macOS install the matching binary in a PATH directory, for example `install -m 755 dist/mitq-linux-amd64 ~/.local/bin/mitq`.

## Write a script

Save as `tags.mtq` and run `mitq tags.mtq`.

```mitq
tags = split("web,old,api", ",")
tags = replace(tags, "old", "native")
print join(tags, " / ")
print len("Աя🙂a"), byteLen("Աя🙂a")
```

The output is `web / native / api` followed by `4 9`. See [strings and arrays](docs/guide.en.md#strings-and-arrays) for Unicode indexing, slicing and search.

Build with `mitq build tags.mtq -o Tags`. Run `.\Tags.exe` on Windows or `./Tags` on Unix. A console program built this way runs without an installed compiler. Packages may require platform libraries.

## Default parameters

```mitq
fn total(price, count = 1) {
    return price * count
}

print total(250), total(250, 3)  // 250 750
```

Run `mitq examples/defaults.mtq`. You can omit trailing [parameters with defaults](docs/guide.en.md#default-parameters). MITQ evaluates defaults at call time and preserves an explicit `null`.

## Anonymous functions

```mitq
double = fn(x) { return x * 2 }
print double(21)  // 42
```

Run `mitq examples/anonymous.mtq`. The [guide](docs/guide.en.md#anonymous-functions) shows how to pass a function to a module and call it from an array.

## Lexical closures

```mitq
fn counter(n = 0) {
    return fn() { n += 1 return n }
}
next = counter()
print next(), next()  // 1 2
```

Each call to `counter` creates independent state. Run `mitq examples/closures.mtq` or read the [closure guide](docs/guide.en.md#lexical-closures).

## Optional function types

```mitq
fn total(price: number, count: number = 1): number {
    return price * count
}
print total(250, 3)  // 750
```

Annotate only the parameters you want to check. Use `string?` for a string or `null`. MITQ checks values on call and return. [Type rules](docs/guide.en.md#optional-function-types) · [Example](examples/annotations.mtq)

## Records

```mitq
record User { name: string, age: number }
user = User { name: "Ani", age: 24 }
user.age += 1
print user.name, user.age  // Ani 25
```

MITQ checks field types when you create or update a record. [Guide](docs/guide.en.md#records) · [Nested records example](examples/records.mtq)

## Variants and match

```mitq
variant Choice { Some(value: string), None }
item = Choice.Some("Ani")
print match item { Choice.Some(name) => name, Choice.None => "Guest" }  // Ani
```

`Choice` has two cases. If you omit `Choice.None`, MITQ reports the missing case before execution. A final `_` arm handles all remaining cases. [Guide](docs/guide.en.md#variants-and-match) · [Example](examples/variants.mtq)

## Strict static type checking

Run `mitq check examples/strict.mtq` to check the program without executing it. Use `mitq --strict main.mtq` or `mitq build --strict main.mtq` to check before running or building. Put `// @mitq-strict` on the first line of the entry file to enable checks every time. [Guide](docs/guide.en.md#strict-static-type-checking) · [Example](examples/strict.mtq)

In VS Code and Cursor, use **MITQ: Check Types** in the command palette.

## Choose an example

| Goal | Where to start |
|---|---|
| Use language features | [Loops](examples/loops.mtq), [operators](examples/operators.mtq), [types](examples/types.mtq), [dictionaries](examples/dictionaries.mtq), [sequences](examples/sequences.mtq) |
| Build a desktop app | [Packages and WebView](docs/packages.en.md), [JavaScript bridge](docs/bridge.en.md), [MITQ Desk](examples/desk/main.mtq) |
| Serve an API with SQL | [Native setup](docs/native.en.md#http-and-databases), [task server](examples/backend/main.mtq), [notes API](examples/database/main.mtq) |
| Build or modify the compiler | [Native builds](docs/build.en.md), [self-hosting](docs/selfhost.en.md) |

For syntax highlighting and snippets, open the editor command palette, choose **Extensions: Install from VSIX...** and select `editor/mitq.vsix`. In a `.mtq` file try `slice`, `iftype` or `fortext`, then press Tab to move through the fields.
