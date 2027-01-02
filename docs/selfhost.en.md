# Self-hosting MITQ Native

[Русский](selfhost.md) · [Building applications](build.en.md)

The build script includes `compiler/native/strict.mtq` in the compiler. It analyzes the user program’s intermediate instructions before interpretation or code generation. Both paths retain runtime guards. After rebuilding, run `mitq check examples/strict.mtq` in the repository.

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
