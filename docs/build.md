# Building native applications

[Русский](build.ru.md) · [Language guide](guide.md) · [Self-hosting](selfhost.md)

In the project directory run

```sh
mitq build main.mtq
```

`main.exe` appears next to the source file on Windows, and `main` on Linux and macOS. Run it with `.\main.exe` in PowerShell or `./main` in a Linux or macOS terminal. On another computer this file and the system libraries for the chosen platform are enough. The recipient does not need to install MITQ or its packages.

Run `mitq build main.mtq` to create an executable next to the script. Use `mitq build examples/sequences.mtq -o Sequences` for a custom output path. On Windows run `.\Sequences.exe`. On Unix run `./Sequences`. MITQ protects existing outputs from replacement.

Run `mitq check examples/strict.mtq` to check the program without executing it. Use `mitq --strict main.mtq` or `mitq build --strict main.mtq` to check before running or building. Put `// @mitq-strict` on the first line of the entry file to enable checks every time. If the checker rejects the program, the compiler leaves the output path untouched. [Strict static type checking](guide.md#strict-static-type-checking)

## What a developer needs

Take the executable from `dist` for your OS and architecture. It includes the MITQ machine code generator and the system procedures written in MITQ. To build a console program, this file and the program sources with their packages are enough. For WebView on Windows, keep three more files, listed below. On macOS the compiler creates a local signature.

The `mitq build` command works without Zig, GCC, Clang, C headers or network access. The `MITQ_CC` and `MITQ_SDK` settings are no longer used. Install imported packages in advance or place local modules next to the script.

## Example with HTML, CSS and JavaScript

From the repository root, build the [project estimate](../examples/estimate/main.mtq). On a developer computer the package only needs to be installed once.

```sh
mitq install webview
mitq build examples/estimate/main.mtq -o Estimate
```

The `-o` option sets the name and the path relative to the current folder. Windows adds the `.exe` extension automatically when it is missing. The destination folder must exist. The builder leaves an existing file unchanged and reports an error. To build again, choose a new name or move the previous version.

Example structure of a custom project

```text
my-app/
  main.mtq
  index.html
  assets/
    style.css
    app.js
```

In MITQ use `webview.file("My App", "index.html")`, and in HTML set `href="assets/style.css"` and `src="assets/app.js"`. [Calling MITQ from JavaScript](bridge.md) works after the build as well.

## File contents

The [MITQ compiler](../compiler/native/backend.mtq) checks syntax, resolves imports and passes the intermediate representation of the program to the machine code generator. It writes processor instructions, calculates jump addresses and gives each function its own entry point. Calls through variables and from JavaScript use the same entry points. No intermediate C files are created. [Self-hosting and result verification](selfhost.md).

The compiler parses the program, resolves imports and emits instructions and executable headers directly. The application contains runtime services for dynamic values, garbage collection, input and output. It can run without MITQ, C or Zig installed. Strings, names and embedded assets can remain readable in a binary. Keep secrets outside the application.

### Dynamic programs

MITQ builds PE, ELF or Mach-O files from scratch. User input, array size, function choice and iteration count can be determined at run time. To check this, build the [example](../examples/dispatch.mtq) and run it several times with different data. The memory management mechanism is described in the [Native guide](native.md).

The `// @mitq-standalone` service comment is no longer needed for the old compiler. Native always creates a standalone application. The old output precomputation mode remains in the version kept for compatibility. Executable file sizes differ between versions.

The finished file contains no interpreter, no MITQ instruction array and no `.mtq` source files. The runtime library serves dynamic types, memory, input and output, error checks and, when needed, WebView. String constants, names and interface assets can be visible when the file is analyzed. Do not store secret keys in them.

## Platforms

| Target | Format |
|---|---|
| Windows x64 | PE executable with an `.exe` extension |
| Linux x64 and ARM64 | ELF |
| macOS Intel and Apple Silicon | Mach-O |

The installed compiler builds for its own target. Produce a separate executable for each OS and architecture. Test the output on each target, including [system WebView requirements](packages.md#runtime-requirements) for desktop apps.

The command creates an application for the system and architecture of the running MITQ. To release for several platforms, run the build on each of them.

| Platform | Result | For WebView applications |
|---|---|---|
| Windows x64 | PE, `.exe` | Edge WebView2 Runtime |
| Linux x64 and ARM64 | ELF | glibc loader, GTK 3 and WebKitGTK 4.1 or 4.0 |
| macOS Intel and Apple Silicon | Mach-O | System AppKit and WKWebView through the Objective-C runtime |

On Linux the builder creates a static ELF for console programs. For applications with `import webview` it adds an ELF loader and an import table for `dlopen` and `dlsym`. Interface libraries are loaded on demand. A graphical application can be built without a graphical session.

On Windows, keep `WebView2Loader.dll`, `WebView2-LICENSE.txt` and `WebView2-NOTICE.txt` next to `mitq.exe` when building for WebView. The packer adds them to the application. Window programs without `print` and `input` start without a console.

On macOS the builder finishes the build with a local ad hoc signature using its own page hash calculation. Preparing an `.app` bundle, Developer ID signing and notarization are not part of the command.

[More about system dependencies](packages.md)

## Bundle a desktop application

```sh
mitq install webview
mitq build examples/estimate/main.mtq -o Estimate
```

With `import webview` the compiler recursively includes supported assets under the script directory, even unreferenced ones. Use an isolated project directory and relative links. The packer skips hidden dot names, symbolic links and `node_modules`. On Windows it also skips hidden files and reparse points. External URLs are not downloaded. Use local assets inside the project folder for offline operation. The packer does not check links in HTML.

Supported assets include HTML, HTM, CSS, JS, MJS, WASM, SVG, PNG, JPG, JPEG, WebP, GIF, ICO, AVIF, WOFF, WOFF2, TTF and OTF. The archive limit is 512 MiB with up to 16,384 entries and 32 directory levels. WebView extracts assets to a temporary directory and cleans them up on normal exit. The browser profile may persist. Console programs start without extraction. Test the program away from its source tree to catch missing assets.
