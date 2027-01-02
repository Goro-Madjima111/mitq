# Packages and desktop applications

[Русский](packages.md) · [English language guide](guide.en.md)

## Install a package

```sh
mitq install examples/packages/geometry.mtq
mitq list
```

In another file, import the module by its filename without the extension.

```mitq
import geometry
print geometry.distanceSquared(3, 4)
```

Run the file to see `25`. Use `mitq remove geometry` to uninstall the package. MITQ checks for a module next to the script first. Installed packages live in `MITQ_HOME` or the `.mitq` directory in the user's home folder. Remove the existing package before installing different contents with the same name.

For a project-local library, save `fn twice(n) { return n * 2 }` in `maths.mtq` beside your script. In the script, write `import maths` and call `maths.twice(21)`. Library files contain only top-level function, record and variant declarations. Use a name of up to 64 lowercase ASCII letters, digits and underscores, starting with a letter or underscore. Avoid reserved words and built-in package names.

Installation from a direct HTTPS URL uses the system curl and supports `MITQ_CA_BUNDLE` for a custom certificate bundle. The file limit is 1 MiB. Review third-party code before installing it. Package installation checks syntax.

## Records in modules

Save the [record](guide.en.md#records) and a function in `models.mtq`.

```mitq
record User { name: string }
fn label(user: User): string { return user.name }
```

In `main.mtq` in the same directory, qualify the record name in literals and type annotations.

```mitq
import models
fn show(user: models.User) { print models.label(user) }
user = models.User { name: "Ani" }
show(user)        // Ani
print type(user)  // models.User
```

## Variants in modules

Define the type and function in `choices.mtq`.

```mitq
variant Choice { Some(value: string), None }
fn sample(): Choice { return Choice.Some("Ani") }
```

Save `main.mtq` in the same directory. Include the module name in the type annotation, constructor and `match` patterns.

```mitq
import choices

fn show(item: choices.Choice): string {
    return match item {
        choices.Choice.Some(name) => name,
        choices.Choice.None => "Guest"
    }
}

print show(choices.sample()), show(choices.Choice.None)
```

Run `mitq main.mtq` to print `Ani Guest`. [Pattern matching rules](guide.en.md#variants-and-match)

## Open a window

Run `mitq install webview` once. The package is built in and can be registered offline. Save this example in a dedicated application folder.

```mitq
import webview
webview.html("MITQ", "<h1>Hello from MITQ</h1>", 640, 420)
```

| Function | Content |
|---|---|
| `webview.html(title, html)` | Inline HTML with optional CSS and JavaScript |
| `webview.file(title, path)` | Local HTML file relative to the script directory |
| `webview.url(title, url)` | HTTP or HTTPS page with the native bridge disabled |

All three take an optional width and height, in that order. Defaults are 900 × 640. Supply both as integers between 200 and 16384. The main script waits for the window to close and receives `null`. Use [the JavaScript bridge](bridge.en.md) for trusted local pages.

## Runtime requirements

- **Windows x64** needs Microsoft Edge WebView2 Runtime. Keep `WebView2Loader.dll` beside the compiler.
- **Linux x64 and ARM64** need glibc, GTK 3, WebKitGTK 4.1 or 4.0 and an X11 or Wayland display. On Ubuntu 24.04 install `libwebkit2gtk-4.1-0`. MITQ calls GTK and WebKitGTK directly.
- **macOS Intel and Apple Silicon** use AppKit and WKWebView in a graphical session.

Try `mitq examples/desktop/main.mtq` for a timer or `mitq examples/desk/main.mtq` for a small desktop. See [native builds](build.en.md) to distribute the application.
