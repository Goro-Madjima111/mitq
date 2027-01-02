# Self-hosting MITQ Native

[Русский](selfhost.ru.md) · [Building applications](build.md)

The build script includes `compiler/native/strict.mtq` in the compiler. It analyzes the user program’s intermediate instructions before interpretation or code generation. Both paths retain runtime guards. After rebuilding, run `mitq check examples/strict.mtq` in the repository.

The first build needs a previous MITQ Native for its platform and the full compiler source for the same target. Both files are included in MITQ-native.zip. In the repository use the pairs from `dist`.

| System | Program | Source | Target number |
|---|---|---|---|
| Windows x64 | mitq.exe | mitq-native.exe.mtq | 1 |
| Linux x64 | mitq-linux-amd64 | mitq-native-linux-amd64.mtq | 0 |
| Linux ARM64 | mitq-linux-arm64 | mitq-native-linux-arm64.mtq | 2 |
| macOS Intel | mitq-darwin-amd64 | mitq-native-darwin-amd64.mtq | 3 |
| macOS Apple Silicon | mitq-darwin-arm64 | mitq-native-darwin-arm64.mtq | 4 |

A previous MITQ Native executable builds the next generation. The standalone distribution includes `compiler.mtq` next to each platform binary. Keep its `// @mitq-compiler` marker on the first line.

Run these commands inside the extracted platform directory on Windows.

```powershell
.\mitq.exe build compiler.mtq -o next
.\next.exe build compiler.mtq -o check
(Get-FileHash .\next.exe).Hash -eq (Get-FileHash .\check.exe).Hash
```

On Linux or macOS use the following commands.

```sh
./mitq build compiler.mtq -o next
./next build compiler.mtq -o check
cmp ./next ./check
```

Identical binaries establish that the two generations reproduced the same output. Run the test suite separately to check behavior.

## Windows

From the repository root in PowerShell run

```powershell
.\dist\mitq.exe build dist\mitq-native.exe.mtq -o next
.\next.exe build dist\mitq-native.exe.mtq -o check
(Get-FileHash .\next.exe).Hash -eq (Get-FileHash .\check.exe).Hash
.\check.exe examples\functions.mtq
```

## Linux and macOS

In the Linux x64 example, replace the platform name from the table if needed.

```sh
target=linux-amd64
chmod +x dist/mitq-$target
./dist/mitq-$target build dist/mitq-native-$target.mtq -o next
./next build dist/mitq-native-$target.mtq -o check
cmp next check
./check examples/functions.mtq
```

The comparison checks that the two generations match. The first lines of the source with the `// @mitq-compiler` marker enable compiler service operations. Ordinary applications do not need the marker.

## Developing from source

In the repository, edit `compiler/compiler.mtq` for the shared scanner, parser and interpreter. MITQ Native builds only the relevant sections of that file. Edit `compiler/native` for platform handling, code generation, memory management and runtime functions. String and array operations live in `sequences.mtq`. The generated copies in `dist` are overwritten on rebuild.

```powershell
.\build.ps1
.\build.ps1 -All
node tests/freestanding.mjs
node tests/native-images.mjs
.\compiler\native\package.ps1
```

The first command builds the host. The second builds all five targets. The host build checks consecutive generations. Node.js is used for development tests. The image tests inspect binary structure. Run target binaries on their own platforms to check runtime behavior. The last command refreshes `MITQ-native.zip`.

Edit the modules in [compiler/native](../compiler/native), not the generated files in `dist`. The shared lexer, parser and interpreter come from [compiler/compiler.mtq](../compiler/compiler.mtq). That file also contains the old code generator, which is not included in Native. The [build.ps1](../compiler/native/build.ps1) script merges the modules, embeds the WebView client and generates the full source. The first build runs the previous Native. The new generation builds the next one. For its own platform the script also compares the hashes of two consecutive generations.

```powershell
.\build.ps1
.\compiler\native\build.ps1 -Target 4
.\build.ps1 -All
.\compiler\native\package.ps1
```

The first command rebuilds the version for the current system. The second produces the compiler for Apple Silicon. The third builds all five variants. The last one updates MITQ-native.zip. For cross-building, the target compiler is created on the current computer. Running it on the target platform is checked separately.

## Verification

- `node tests/freestanding.mjs` checks three generations in a separate folder with an empty PATH, console scripts, packages, memory allocation and matching results when running and after the build.
- `node tests/native-images.mjs` checks the ELF tables of both Linux versions, the Mach-O headers and the page hashes of both macOS versions.
- `node tests/native-webview.mjs dist/mitq.exe` checks a local page, calls, events, error handling and moving the application without the project folder. For Unix, use the program name from the table.
- `node tests/native-https.mjs dist/mitq.exe` checks HTTPS loading through a local server and the refusal of a redirect to HTTP.

On Linux the compiler starts without a system loader. If the glibc loader is available when a script starts, MITQ passes the same executable to it before reading input. This needs access to `/proc/self/exe`. Build and package commands work without this handover. The [ELF generator](../compiler/native/elf.mtq) creates address tables and function call code for System V x86-64 and AAPCS64. In graphical applications the loader is specified in `PT_INTERP`.

The previous implementation is stored in `dist/legacy`. Its separate tests use the old generator and templates. The regular build and Native applications do not load them.
