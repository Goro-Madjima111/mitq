# MITQ Native

MITQ Native contains the executable and complete compiler source for each target. The commands below assume the root of the extracted `MITQ-native.zip` archive. The repository keeps its executables in `dist` instead. See `docs/guide.md` for the English language guide and `docs/guide.ru.md` for Russian. The Russian version of this document is `docs/native.ru.md` in the repository and `README.ru.md` in the `MITQ-native.zip` archive.

The archive contains five MITQ versions for Windows x64, Linux x64 and ARM64, macOS Intel and Apple Silicon. Each runs scripts and builds executables for its platform. The compiler does not need C, Zig, Python, Node.js or an external MITQ library.

## First run

On Windows x64 use PowerShell. Open PowerShell in the root of the extracted archive.

```powershell
.\windows-amd64\mitq.exe examples\scores.mtq
.\windows-amd64\mitq.exe install webview
.\windows-amd64\mitq.exe build examples\estimate\main.mtq -o Estimate
.\Estimate.exe
```

```powershell
.\windows-amd64\mitq.exe examples\sequences.mtq
.\windows-amd64\mitq.exe build examples\sequences.mtq -o Sequences
.\Sequences.exe
```

On Linux or macOS choose `linux-amd64`, `linux-arm64`, `darwin-amd64` or `darwin-arm64`. Replace `linux-amd64` in these commands with your directory. For Linux ARM64 it is `linux-arm64`, for Mac `darwin-amd64` or `darwin-arm64`. macOS support is experimental.

```sh
chmod +x linux-amd64/mitq
./linux-amd64/mitq examples/scores.mtq
./linux-amd64/mitq install webview
./linux-amd64/mitq build examples/estimate/main.mtq -o Estimate
./Estimate
```

```sh
chmod +x linux-amd64/mitq
./linux-amd64/mitq examples/sequences.mtq
./linux-amd64/mitq build examples/sequences.mtq -o Sequences
./Sequences
```

The first output line is `4 9 🙂`. It shows Unicode code points, UTF-8 bytes and the character at index 2. Try `examples/types.mtq` to compare zero with `null`, `examples/loops.mtq` for loops and `examples/dictionaries.mtq` for ordered string keys.

The remaining instructions use `mitq` as shorthand for your platform executable. `mitq -` reads source from standard input. `mitq build main.mtq` writes a program beside the source. Use `-o` for a new destination. Existing outputs are protected. A program with WebView includes resources from the script directory tree. Keep the application in a separate folder without stray HTML, CSS, JS, images and fonts.

## Types and conversions

Run `mitq examples/types.mtq` or build the example with `mitq build examples/types.mtq -o Types`. The interpreter and the compiled program use the same rules.

- `null` means no value. Functions without an explicit result return it. Output now uses `null` instead of the former `nil`. Compare a value with `null` directly, for example `if price == null`.
- `type(value)` returns one of seven names as a string — `number`, `boolean`, `string`, `array`, `dictionary`, `function` or `null`.
- `num("12.50")` gives `12.5`, `num(true)` gives `1`, `num(false)` gives `0`. Empty text and `null` cause an error.
- `str(value)` returns the string in `print` format without a newline. Use `http.json` for JSON exchange.

## Default parameters

Run `mitq examples/defaults.mtq` or build it with `mitq build examples/defaults.mtq -o Defaults`. For a declaration such as `fn total(price, count = 1)`, calling `total(250)` sets `count` to one. Explicitly passing `null` sets it to `null`. Both execution modes evaluate missing defaults from left to right on each call.

Run `mitq examples/anonymous.mtq` or build it with `mitq build examples/anonymous.mtq -o Anonymous`. The example passes a function to another function and calls one stored in an array.

Run `mitq examples/closures.mtq` or compile it with `mitq build examples/closures.mtq -o Closures`. The two counters print `1 2 11 5`. The shared wallet prints `125`.

Run `mitq examples/annotations.mtq` or compile it with `mitq build examples/annotations.mtq -o Annotations`. Both modes check annotated parameters at call time and the result when the function returns. Unknown type names fail during parsing.

Run `mitq examples/records.mtq` or build it with `mitq build examples/records.mtq -o Records`. Reading `team.owner.name` returns `Ani`. Updating the nested owner preserves the original user.

Run `mitq examples/variants.mtq` or build it with `mitq build examples/variants.mtq -o Variants`. Both modes check that `match` covers every case before execution.

Run `mitq check examples/strict.mtq` to check the program without executing it. Use `mitq --strict main.mtq` or `mitq build --strict main.mtq` to check before running or building. Put `// @mitq-strict` on the first line of the entry file to enable checks every time.

## Conditions and operators

Run `mitq examples/operators.mtq` or build the program with `mitq build examples/operators.mtq -o Operators`. It prints `Grade B` and `Points 20` on separate lines.

In an `if … else if … else` chain the first matching branch runs. Remainder `%` has the same precedence as `*` and `/`. The operators `+=`, `-=`, `*=` and `/=` update variables and array elements. In `scores[index()] += 10` the call `index()` happens once. Strings can be concatenated with `+=`.

## Loops

Run `mitq examples/loops.mtq` or build the example with `mitq build examples/loops.mtq -o Loops`. The result is the same in both modes. The program skips invalid scores with `continue`, ends the pass with `break`, counts backwards with `for i in range(3, 0, -1)` and doubles a number in a `while` loop.

## Strings and arrays

Run `mitq examples/sequences.mtq` or build the example with `mitq build examples/sequences.mtq -o Sequences`. The string `"Աя🙂a"` has four Unicode code points and nine UTF-8 bytes. Use `len` for the length and `byteLen` for the size in bytes. Indices and slice bounds are measured in code points.

The functions `slice`, `find`, `contains`, `replace`, `split`, `concat` and `remove` work on strings and arrays. The `join` function joins an array of strings. Detailed examples are in `docs/guide.md` and `docs/guide.ru.md`.

## Dictionaries

Run `mitq examples/dictionaries.mtq` or build the example with `mitq build examples/dictionaries.mtq -o Dictionaries`. Dictionaries are available without installing packages.

```mitq
scores = {"Ani": 90, "Aram": 80}
scores["Ani"] += 5
scores["Mariam"] = 85
for name in scores { print name, scores[name] }
scores = remove(scores, "Aram")
print len(scores), keys(scores)
```

`has(scores, name)` checks whether a string key exists. `getOr(scores, name, 0)` returns `0` when the key is absent. Reading a missing key directly stops the program with an error. A `for` loop preserves insertion order and the original set of keys.

A dictionary stores pairs in insertion order and uses a hash table for string lookup. On assignment, mutable containers along the path to the value are copied, so updating a large dictionary takes time proportional to its size. The previous version remains available through other variables.

## Packages

```sh
mitq install examples/packages/geometry.mtq
mitq list
```

Run `mitq install examples/packages/geometry.mtq`, then `mitq list`. Add two lines to your `main.mtq` file.

```mitq
import geometry
print geometry.distanceSquared(3, 4)
```

A script containing `import geometry` followed by `print geometry.distanceSquared(3, 4)` prints `25`. The command `mitq main.mtq` prints `25`. Remove the installed copy with `mitq remove geometry`. MITQ checks for a module next to the script first. Local modules next to the script take priority over `MITQ_HOME` or the default `.mitq` directory under your home folder. The name `webview` is reserved. Its installation works without internet. Regular libraries contain function, record and variant declarations. To change the contents of an installed package, remove the previous copy.

Direct HTTPS links need system curl. Unix uses `/usr/bin/curl`; Windows uses curl.exe from the system directory. To use your own certificate authority, set `MITQ_CA_BUNDLE`. The file limit is 1 MiB. Installation checks syntax; verify trust in the package author yourself.

## HTTP and databases

The task example uses `mitq install http`, `mitq install auth` and `mitq install db`. For a fresh database set `MITQ_JWT_SECRET` to 64 random hexadecimal characters. Keep the original signing key when migrating existing users. Run `mitq examples/backend/main.mtq` or build a separate file with `mitq build examples/backend/main.mtq -o Tasks`. The server binds to `127.0.0.1` on port 8080 unless `MITQ_PORT` overrides the port. Public HTTPS deployment uses a reverse proxy. The archive includes Caddy configuration and deployment notes under `examples/backend`.

### Task API and HTTPS

Register through `POST /auth/register` and sign in through `POST /auth/login`. All other requests require the issued JWT, sent in the Bearer authorization header for protected routes. Users manage their own tasks. Administrators can manage all tasks and roles. See [the guide, request examples and function reference](../examples/backend/README.md) and [HTTPS through Caddy](../examples/backend/SERVER.md).

The `auth` package calls system cryptography libraries. Windows uses CNG, macOS uses CommonCrypto, and Linux needs glibc and OpenSSL 3 (`libcrypto.so.3`).

### SQLite and PostgreSQL

The `mitq install db` command registers the SQL package. The default database is SQLite in `mitq-data.sqlite3`. Set `MITQ_DATABASE_URL` before the first run to select PostgreSQL. Both backends use parameterized queries. SQLite uses system libraries on Windows and macOS; on Linux with glibc `libsqlite3.so.0` is needed. For PostgreSQL install a libpq client library for the matching architecture or set `MITQ_LIBPQ` to its absolute path. SQLite and libpq libraries load on connection.

The notes example in `examples/database` uses the HTTP and database packages. Install `mitq install http` as well and follow [the notes API guide](../examples/database/README.md). In the MITQ Native archive this guide is at `examples/database/README.md`. The command `mitq build examples/database/main.mtq -o Notes` builds one server for both databases. The driver is selected at startup through `MITQ_DATABASE_URL`.

## WebView

The MITQ Desk example in `examples/desk` shows control of several windows inside one WebView. Install the package with `mitq install webview` and run `mitq examples/desk/main.mtq` from the project root.

- On Windows you need Edge WebView2 Runtime. Leave the loader DLL and both licensing text files next to the compiler. A built application includes them automatically.
- On Linux you need an X11 or Wayland graphical session, the glibc system loader, GTK 3 and WebKitGTK 4.1 or 4.0. On Ubuntu 24.04 run `sudo apt install libwebkit2gtk-4.1-0`. GTK and WebKitGTK load when the first window opens. GJS and GObject Introspection bindings are not required. Console applications work without graphics libraries.
- On macOS MITQ Native loads AppKit and WebKit when the first window opens. MITQ code creates a WKWebView, registers a delegate and handles events through the Objective-C runtime. A graphical session is required. Mac builds are experimental. The ad hoc signature is for local runs and does not replace Developer ID and notarization.

The `examples/estimate` example passes data from JavaScript to MITQ through `mitq.call`. Run it with `mitq examples/estimate/main.mtq`. Register the function explicitly before opening the window with `webview.bind`. Events are sent from a handler through `webview.emit`. Only local pages from `webview.file` and `webview.html` get access to handlers. Load only trusted local code. The built-in bridge is not enabled for `webview.url`. The window blocks script execution until it closes.

## Memory

Memory management is automatic. The collector checks the stack and global variables at function calls and iteration boundaries. It then walks reachable arrays, dictionary keys and values, and buffers, and returns free blocks to reuse lists. Objects are not moved. The first collection threshold is 8 MiB of allocated blocks. The next threshold takes the size of live data into account. Freed blocks remain with the process until exit, so memory usage in Task Manager may not decrease. A separate memory area is used for the one-time compilation stage and system data.

## Self-hosting

Each platform directory contains the program and its source `compiler.mtq`. In the Windows directory run

```powershell
.\mitq.exe build compiler.mtq -o next
.\next.exe build compiler.mtq -o check
(Get-FileHash .\next.exe).Hash -eq (Get-FileHash .\check.exe).Hash
```

On Linux or macOS run in your platform directory

```sh
./mitq build compiler.mtq -o next
./next build compiler.mtq -o check
cmp ./next ./check
```

The comparison checks reproducibility of two generations. The first build needs a ready MITQ Native. Keep the first `// @mitq-compiler` line when editing the compiler source.
