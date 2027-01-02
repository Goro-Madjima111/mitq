# MITQ

[Русский](README.ru.md) · English

![MITQ](brand/mitq.svg)

MITQ takes its name from the Armenian word «միտք», meaning “thought”. Use it for command-line tools, desktop applications and HTTP APIs. You can run a script directly or build a standalone native executable. The default compiler, package manager and garbage collector are written in MITQ.

MITQ is a language for console and windowed applications. `mitq main.mtq` runs a program in the interpreter. `mitq build main.mtq` generates x86-64 or ARM64 machine code directly. The webview package uses the system web engine. Run the first program from the project root with `mitq main.mtq`.

[Language guide](docs/guide.md) · [Native distribution](docs/native.md) · [Roadmap](docs/roadmap.md) · [Examples](examples) · [VS Code and Cursor extension](editor/mitq.vsix)

## MITQ Native

[MITQ Native](docs/native.md) is the default on Windows x64, Linux x64 and ARM64, macOS Intel and Apple Silicon. The compiler, package manager and garbage collector are written in MITQ. Building applications and self-building need no C or Zig. [Download the archive](MITQ-native.zip) with ready-made programs, sources for self-building and examples.

Windows need a system web engine. On Linux MITQ Native calls GTK 3 and WebKitGTK 4.1 or 4.0 directly. On Ubuntu 24.04 install `sudo apt install libwebkit2gtk-4.1-0`. macOS builds are experimental. [Requirements and install commands](docs/packages.md).

## Run by name

In the folder with [main.mtq](main.mtq), run `mitq main.mtq`. From another folder, pass the path, for example `mitq "C:\My Scripts\main.mtq"`.

On Windows, install the command once with `.\install.ps1` from the project root, provided the `%USERPROFILE%\.local\bin` folder is already in PATH. The command uses the current `dist\mitq.exe` file, so no second install is needed after a rebuild. If you move the project, update the path in `%USERPROFILE%\.local\bin\mitq.cmd`.

On Linux and macOS, place the matching executable in a directory from PATH under the name `mitq`. For example, for Linux x64 with ~/.local/bin in PATH, run `install -m 755 dist/mitq-linux-amd64 ~/.local/bin/mitq`.

## Build into a single file

`mitq build main.mtq` creates `main.exe` next to the program on Windows or `main` on Linux and macOS. MITQ writes the executable file directly. Building MITQ programs needs no Zig, GCC or C headers. After installing webview, run `mitq build examples/estimate/main.mtq -o Estimate` to build the example together with HTML, CSS and JavaScript. [Building and system requirements](docs/build.md).

## Self-hosting

[The compiler is written in MITQ](compiler/native). A ready `mitqc` can build the next version from a single source file. On Windows, from the project root run

```powershell
.\dist\mitqc.exe build dist\mitq-native.exe.mtq -o mitqc-next
.\mitqc-next.exe build examples\functions.mtq -o Functions
.\Functions.exe
```

[How to verify self-building and change the compiler](docs/selfhost.md).

## HTTP API and HTTPS

The `http` and `auth` packages let you write servers for websites and desktop applications in MITQ. The [task server](examples/backend/main.mtq) shows registration, password sign-in, a 15-minute JWT, the `user` and `admin` roles and separation of data between users.

Install the packages with `mitq install http`, `mitq install auth` and `mitq install db`. For a new database, set `MITQ_JWT_SECRET` to 64 random hexadecimal characters. When you migrate existing users, keep their previous signing key. By default the server uses SQLite (`mitq-data.sqlite3`). For PostgreSQL, set `MITQ_DATABASE_URL` before the first run. Run `mitq examples/backend/main.mtq`. The default local address is `127.0.0.1:8080`. When upgrading from a shared token, make a backup of the data and create a new secret. The signing key stays on the server.

[Local run and requests](examples/backend/README.md) · [HTTPS through Caddy and systemd startup](examples/backend/SERVER.md) · [Ready builds for five platforms](MITQ-Backend.zip)

To update the server archive from source, run `.\build.ps1 -All`, then `.\compiler\native\package-backend.ps1`. Verifying HTTPS needs Caddy, for example `node tests/native-backend-tls.mjs dist/mitq.exe C:\Tools\caddy.exe`.

## SQLite and PostgreSQL

Run `mitq install db` to work with SQL. The [notes API](examples/database/README.md) also needs `mitq install http`. Choose the database with `MITQ_DATABASE_URL` and set `MITQ_API_TOKEN` for access to this example. One executable works with both database servers.

```mitq
import db

conn = db.sqlite(":memory:")
if conn == false {
    print db.error()
} else {
    print db.query(conn, "SELECT $1 + $2", [20, 22])
    db.close(conn)
}
```

[Connecting, query parameters and transactions](examples/database/README.md) · [Server code](examples/database/main.mtq)

## Package manager and WebView

```sh
mitq install webview
mitq examples/estimate/main.mtq
mitq list
mitq examples/desktop/main.mtq
mitq examples/desk/main.mtq
```

[MITQ Desk](examples/desk/README.md) is a [small desktop](docs/desk.png) with windows, a Start menu, tasks, notes, a calculator, a timer and a pixel editor. To build a single EXE without a console window, run `.\examples\desk\build.ps1` from the project root on Windows.

The [MITQ Focus timer](examples/desktop/main.mtq) opens in a separate window. On Windows, keep WebView2Loader.dll next to mitq.exe. The Edge WebView2 Runtime is required. On macOS WKWebView is used, on Linux GTK 3 and WebKitGTK. [Installation, API, system requirements and custom packages](docs/packages.md).

The [project estimate](examples/estimate/main.mtq) shows how to [call MITQ from JavaScript and receive events](docs/bridge.md). Changes to the `src/webview/client.js` client are picked up when Native is rebuilt.

## Start from the repository

Open a terminal in the project root. If you downloaded the smaller [MITQ Native archive](MITQ-native.zip), use [its layout](docs/native.md) instead.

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

The output is `web / native / api` followed by `4 9`. See [strings and arrays](docs/guide.md#strings-and-arrays) for Unicode indexing, slicing and search.

Build with `mitq build tags.mtq -o Tags`. Run `.\Tags.exe` on Windows or `./Tags` on Unix. A console program built this way runs without an installed compiler. Packages may require platform libraries.

## Types and conversions

```mitq
price = "12.50"
if type(price) == "string" {
    price = num(price)
}
if price != null {
    print "Price: " + str(price)
}
```

`type` returns the type name, `num` converts a value to a number and `str` converts it to a string. The value `null` means missing data. Run `mitq examples/types.mtq` to see how the [example](examples/types.mtq) tells a zero price from an unknown one. [Type table and conversion rules](docs/guide.md#types-and-conversions).

## Conditions and operators

```mitq
points = 7
points += 3
if points == 0 {
    print "No points"
} else if points % 2 == 0 {
    print "Even number of points", points
} else {
    print "Odd number of points", points
}
```

Run `mitq examples/operators.mtq` to try the [example with scores](examples/operators.mtq). The [guide](docs/guide.md#expressions) covers the precedence of `%`, how `+=` works with strings and updating array elements with `+=`, `-=`, `*=` and `/=`.

## Loops

MITQ Native has `repeat` for a fixed number of repetitions, `while` for checking a condition and `for … in` for arrays, dictionary keys and integer ranges. The `break` and `continue` commands work in all three loops.

```mitq
for score in [80, 105, 90, -1, 100] {
    if score == -1 { break }
    if score > 100 { continue }
    print score
}
```

The program prints 80 and 90. Run `mitq examples/loops.mtq` to see the [full example](examples/loops.mtq) with an average, a countdown and a `while` loop. [Syntax and traversal rules](docs/guide.md#conditions-and-loops).

## Strings and arrays

```mitq
name = "Աя🙂a"
print len(name), byteLen(name), name[2]  // 4 9 🙂
tags = split("web,old,api", ",")
print join(replace(tags, "old", "native"), " / ")
```

Run `mitq examples/sequences.mtq`. The [example](examples/sequences.mtq) shows search, replacement and removal of elements. [English reference](docs/guide.md#strings-and-arrays) · [Russian guide](docs/guide.ru.md#строки-и-массивы).

## Dictionaries

```mitq
counts = {}
for name in ["Ani", "Aram", "Ani"] {
    counts[name] = getOr(counts, name, 0) + 1
}
for name in counts {
    print name, counts[name]
}
```

The program prints `Ani 2` and `Aram 1`. Dictionary keys are strings, and traversal order matches insertion order. Run `mitq examples/dictionaries.mtq` for the [full example](examples/dictionaries.mtq). The [guide](docs/guide.md#dictionaries) describes `has`, `getOr`, `keys`, `len`, `remove` and changing nested values.

## Functions

```mitq
fn total(price, count = 1) {
    return price * count
}

print total(250), total(250, 3)  // 250 750
```

Run `mitq examples/defaults.mtq`. [Default parameters](docs/guide.md#default-parameters) can be omitted from the end of the list. Their expressions are evaluated at call time. An explicit `null` value is preserved.

Run `mitq examples/functions.mtq`. The [example](examples/functions.mtq) shows how to declare a function, pass it as an argument, return it from another function and call it from an array.

## Default parameters

```mitq
fn total(price, count = 1) {
    return price * count
}

print total(250), total(250, 3)  // 250 750
```

Run `mitq examples/defaults.mtq`. You can omit trailing [parameters with defaults](docs/guide.md#default-parameters). MITQ evaluates defaults at call time and preserves an explicit `null`.

## Anonymous functions

```mitq
double = fn(x) { return x * 2 }
print double(21)  // 42
```

Run `mitq examples/anonymous.mtq`. The [guide](docs/guide.md#anonymous-functions) shows how to pass a function to a module and call it from an array.

## Lexical closures

```mitq
fn counter(n = 0) {
    return fn() { n += 1 return n }
}
next = counter()
print next(), next()  // 1 2
```

Each call to `counter` creates independent state. Run `mitq examples/closures.mtq` or read the [closure guide](docs/guide.md#lexical-closures).

## Optional function types

```mitq
fn total(price: number, count: number = 1): number {
    return price * count
}
print total(250, 3)  // 750
```

Annotate only the parameters you want to check. Use `string?` for a string or `null`. MITQ checks values on call and return. [Type rules](docs/guide.md#optional-function-types) · [Example](examples/annotations.mtq)

## Records

```mitq
record User { name: string, age: number }
user = User { name: "Ani", age: 24 }
user.age += 1
print user.name, user.age  // Ani 25
```

MITQ checks field types when you create or update a record. [Guide](docs/guide.md#records) · [Nested records example](examples/records.mtq)

## Variants and match

```mitq
variant Choice { Some(value: string), None }
item = Choice.Some("Ani")
print match item { Choice.Some(name) => name, Choice.None => "Guest" }  // Ani
```

`Choice` has two cases. If you omit `Choice.None`, MITQ reports the missing case before execution. A final `_` arm handles all remaining cases. [Guide](docs/guide.md#variants-and-match) · [Example](examples/variants.mtq)

## Strict static type checking

Run `mitq check examples/strict.mtq` to check the program without executing it. Use `mitq --strict main.mtq` or `mitq build --strict main.mtq` to check before running or building. Put `// @mitq-strict` on the first line of the entry file to enable checks every time. [Guide](docs/guide.md#strict-static-type-checking) · [Example](examples/strict.mtq)

In VS Code and Cursor, use **MITQ: Check Types** in the command palette.

## Choose an example

| Goal | Where to start |
|---|---|
| Use language features | [Loops](examples/loops.mtq), [operators](examples/operators.mtq), [types](examples/types.mtq), [dictionaries](examples/dictionaries.mtq), [sequences](examples/sequences.mtq) |
| Build a desktop app | [Packages and WebView](docs/packages.md), [JavaScript bridge](docs/bridge.md), [MITQ Desk](examples/desk/main.mtq) |
| Serve an API with SQL | [Native setup](docs/native.md#http-and-databases), [task server](examples/backend/main.mtq), [notes API](examples/database/main.mtq) |
| Build or modify the compiler | [Native builds](docs/build.md), [self-hosting](docs/selfhost.md) |

For syntax highlighting and snippets, open the editor command palette, choose **Extensions: Install from VSIX...** and select `editor/mitq.vsix`. In a `.mtq` file try `slice`, `iftype` or `fortext`, then press Tab to move through the fields.
## Interactive example

In PowerShell, run `mitq examples\scores.mtq`. Enter a name and three scores, one per line. The [program](examples/scores.mtq) uses keyboard input, arrays, boolean operators and an average function. On Linux and macOS, use `examples/scores.mtq` instead of `examples/hello.mtq` in the table below.

## Quick start

Open a terminal in the project root and choose the command for your system.

| System | Command |
|---|---|
| Windows x64, PowerShell | `.\dist\mitq.exe examples\hello.mtq` |
| Linux x64 | `./dist/mitq-linux-amd64 examples/hello.mtq` |
| Linux ARM64 | `./dist/mitq-linux-arm64 examples/hello.mtq` |
| macOS Apple Silicon | `./dist/mitq-darwin-arm64 examples/hello.mtq` |
| macOS Intel | `./dist/mitq-darwin-amd64 examples/hello.mtq` |

On Linux and macOS, grant the file execute permission on the first run, for example `chmod +x dist/mitq-linux-amd64`. `uname -m` shows the architecture. For x86_64 choose amd64, for aarch64 or arm64 choose arm64.

For syntax highlighting, open the editor command palette, choose **Extensions: Install from VSIX...** and select `editor/mitq.vsix`. If the editor already shows MITQ for .mtq files, this step can be skipped.

## Development and verification

In PowerShell 7, from the project root run

```powershell
.\build.ps1
node tests/freestanding.mjs
node tests/native-images.mjs
node tests/native-http.mjs dist/mitq.exe
node tests/native-db.mjs dist/mitq.exe
node tests/native-https.mjs dist/mitq.exe
node tests/native-webview.mjs dist/mitq.exe
```

For Unix, pass the path to your build from the table. The HTTPS test uses a local server and a temporary certificate and needs OpenSSL. Window tests need a graphical session. Node.js is used for the tests.

`.\build.ps1 -All` builds all five variants. The `.\compiler\native\package.ps1` script releases MITQ-native.zip. The `.\package.ps1` script creates an archive of the whole project, including the historical version. Old binaries are kept in `dist/legacy`. The `-Legacy` and `-RebuildRuntime` options apply only to that version. They do not take part in the Native build.
