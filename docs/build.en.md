# Building native applications

[Русский](build.md) · [Language guide](guide.en.md) · [Self-hosting](selfhost.en.md)

Run `mitq build main.mtq` to create an executable next to the script. Use `mitq build examples/sequences.mtq -o Sequences` for a custom output path. On Windows run `.\Sequences.exe`. On Unix run `./Sequences`. MITQ protects existing outputs from replacement.

Run `mitq check examples/strict.mtq` to check the program without executing it. Use `mitq --strict main.mtq` or `mitq build --strict main.mtq` to check before running or building. Put `// @mitq-strict` on the first line of the entry file to enable checks every time. If the checker rejects the program, the compiler leaves the output path untouched. [Strict static type checking](guide.en.md#strict-static-type-checking)

The compiler parses the program, resolves imports and emits instructions and executable headers directly. The application contains runtime services for dynamic values, garbage collection, input and output. It can run without MITQ, C or Zig installed. Strings, names and embedded assets can remain readable in a binary. Keep secrets outside the application.

| Target | Format |
|---|---|
| Windows x64 | PE executable with an `.exe` extension |
| Linux x64 and ARM64 | ELF |
| macOS Intel and Apple Silicon | Mach-O |

The installed compiler builds for its own target. Produce a separate executable for each OS and architecture. Test the output on each target, including [system WebView requirements](packages.en.md#runtime-requirements) for desktop apps.

## Bundle a desktop application

```sh
mitq install webview
mitq build examples/estimate/main.mtq -o Estimate
```

With `import webview` the compiler recursively includes supported assets under the script directory, even unreferenced ones. Use an isolated project directory and relative links. The packer skips hidden dot names, symbolic links and `node_modules`. On Windows it also skips hidden files and reparse points. External URLs are not downloaded.

Supported assets include HTML, HTM, CSS, JS, MJS, WASM, SVG, PNG, JPG, JPEG, WebP, GIF, ICO, AVIF, WOFF, WOFF2, TTF and OTF. The archive limit is 512 MiB with up to 16,384 entries and 32 directory levels. WebView extracts assets to a temporary directory and cleans them up on normal exit. The browser profile may persist. Test the program away from its source tree to catch missing assets.
