# MITQ Native

MITQ Native contains the executable and complete compiler source for each target. The commands below assume the root of the extracted `MITQ-native.zip` archive. The repository keeps its executables in `dist` instead. See `docs/guide.en.md` for the English language guide and `docs/guide.md` for Russian.

## First run

On Windows x64 use PowerShell.

```powershell
.\windows-amd64\mitq.exe examples\sequences.mtq
.\windows-amd64\mitq.exe build examples\sequences.mtq -o Sequences
.\Sequences.exe
```

On Linux or macOS choose `linux-amd64`, `linux-arm64`, `darwin-amd64` or `darwin-arm64`. Replace `linux-amd64` in these commands with your directory. macOS support is experimental.

```sh
chmod +x linux-amd64/mitq
./linux-amd64/mitq examples/sequences.mtq
./linux-amd64/mitq build examples/sequences.mtq -o Sequences
./Sequences
```

The first output line is `4 9 🙂`. It shows Unicode code points, UTF-8 bytes and the character at index 2. Try `examples/types.mtq` to compare zero with `null`, `examples/loops.mtq` for loops and `examples/dictionaries.mtq` for ordered string keys.

The remaining instructions use `mitq` as shorthand for your platform executable. `mitq -` reads source from standard input. `mitq build main.mtq` writes a program beside the source. Use `-o` for a new destination. Existing outputs are protected.

## Default parameters

Run `mitq examples/defaults.mtq` or build it with `mitq build examples/defaults.mtq -o Defaults`. For a declaration such as `fn total(price, count = 1)`, calling `total(250)` sets `count` to one. Explicitly passing `null` sets it to `null`. Both execution modes evaluate missing defaults from left to right on each call.

Run `mitq examples/anonymous.mtq` or build it with `mitq build examples/anonymous.mtq -o Anonymous`. The example passes a function to another function and calls one stored in an array.

Run `mitq examples/closures.mtq` or compile it with `mitq build examples/closures.mtq -o Closures`. The two counters print `1 2 11 5`. The shared wallet prints `125`.

Run `mitq examples/annotations.mtq` or compile it with `mitq build examples/annotations.mtq -o Annotations`. Both modes check annotated parameters at call time and the result when the function returns. Unknown type names fail during parsing.

Run `mitq examples/records.mtq` or build it with `mitq build examples/records.mtq -o Records`. Reading `team.owner.name` returns `Ani`. Updating the nested owner preserves the original user.

Run `mitq examples/variants.mtq` or build it with `mitq build examples/variants.mtq -o Variants`. Both modes check that `match` covers every case before execution.

Run `mitq check examples/strict.mtq` to check the program without executing it. Use `mitq --strict main.mtq` or `mitq build --strict main.mtq` to check before running or building. Put `// @mitq-strict` on the first line of the entry file to enable checks every time.

## Packages

Run `mitq install examples/packages/geometry.mtq`, then `mitq list`. A script containing `import geometry` followed by `print geometry.distanceSquared(3, 4)` prints `25`. Remove the installed copy with `mitq remove geometry`. Local modules next to the script take priority over `MITQ_HOME` or the default `.mitq` directory under your home folder.

## HTTP and databases

The task example uses `mitq install http`, `mitq install auth` and `mitq install db`. For a fresh database set `MITQ_JWT_SECRET` to 64 random hexadecimal characters. Keep the original signing key when migrating existing users. Run `mitq examples/backend/main.mtq` or build it with `mitq build examples/backend/main.mtq -o Tasks`. The server binds to `127.0.0.1` on port 8080 unless `MITQ_PORT` overrides the port. Public HTTPS deployment uses a reverse proxy. The archive includes Caddy configuration and deployment notes under `examples/backend`.

Register through `POST /auth/register` and sign in through `POST /auth/login`. Send the issued JWT in the Bearer authorization header for protected routes. Users manage their own tasks. Administrators can manage all tasks and roles.

The default database is SQLite in `mitq-data.sqlite3`. Set `MITQ_DATABASE_URL` before startup to select PostgreSQL. Both backends use parameterized queries. For PostgreSQL install a matching libpq client or set `MITQ_LIBPQ` to its absolute path. SQLite uses system libraries on Windows and macOS. Linux needs glibc and `libsqlite3.so.0`. The authentication package uses Windows CNG, macOS CommonCrypto or OpenSSL 3 on Linux. The notes example in `examples/database` uses the HTTP and database packages.

## Desktop applications

Install `webview` with `mitq install webview` and run `mitq examples/estimate/main.mtq`. For a multi-window interface inside one WebView try `examples/desk/main.mtq`. Keep HTML, styles, scripts and images together in a dedicated application directory before building. Windows needs WebView2 Runtime and the supplied loader DLL. Linux uses GTK 3 and WebKitGTK 4.1 or 4.0. macOS uses WKWebView.

## Memory and self-hosting

The non-moving garbage collector checks live values at calls and loop boundaries and traces arrays, dictionaries and compiler buffers. Freed blocks are reused inside the process. The first collection threshold is 8 MiB. Subsequent thresholds depend on live data.

Inside your platform directory, use the bundled compiler to build `compiler.mtq`. Two successive generations should match. Leave the first `// @mitq-compiler` line intact.

```powershell
.\mitq.exe build compiler.mtq -o next
.\next.exe build compiler.mtq -o check
(Get-FileHash .\next.exe).Hash -eq (Get-FileHash .\check.exe).Hash
```

```sh
./mitq build compiler.mtq -o next
./next build compiler.mtq -o check
cmp ./next ./check
```
