# Packages and desktop applications

[Русский](packages.ru.md) · [English language guide](guide.md)

[Language guide](guide.md) · [Timer source](../examples/desktop)

## First window

From the project folder run two commands. Installation is needed once per user.

```sh
mitq install webview
mitq examples/desktop/main.mtq
```

The program opens a separate window with a timer. Choose a mode and press «Начать» (Start). Space pauses and resumes the timer. The «Сбросить» (Reset) button restores the initial duration. After the window closes, MITQ continues with the next command.

For a minimal application save this code in the `app.mtq` file inside a dedicated application folder and run `mitq app.mtq`.

```mitq
import webview

title = "My application"
page = "<h1>Hello from MITQ!</h1><button onclick='this.textContent=42'>Press</button>"
webview.html(title, page, 640, 420)
print "Window closed"
```

In Cursor or VS Code type `webapp` and choose the template from the suggestions. There are also `wvhtml`, `wvfile`, `wvurl` and `import`.

## webview 1.0.0 API

| Function | Window content |
|---|---|
| `webview.html("Title", html)` | An HTML string that can contain styles and JavaScript |
| `webview.file("Title", "index.html")` | A local page. The relative path is resolved from the directory of the running `.mtq` script |
| `webview.url("Title", "https://example.org")` | A page over HTTP or HTTPS |

You can pass two more arguments to `file`, `url` and `html`: width and height. The default size is 900 × 640. Both values must be integers from 200 to 16384. The title and content must be strings. When reading code from standard input, relative paths are resolved from the current folder.

In the [example](../examples/desktop/main.mtq) MITQ creates a window, and [index.html](../examples/desktop/index.html) contains the layout, styles and button handlers. For an application with several files, place CSS and JS next to the HTML and link them with relative paths. Browser restrictions for `file://` apply to local pages. Open only trusted pages. When inserting data into HTML, account for escaping.

Opening a window blocks the main script until the window closes and returns `null`. The built-in bridge is not enabled for `webview.url`. While the window is open, a local page can call MITQ functions through `mitq.call`. Use `webview.bind("name", handler)` before opening and `webview.emit("event", value)` inside a handler. [Data exchange guide](bridge.md).

## Runtime requirements

[MITQ Native](native.md) controls the window and bridge through [MITQ code](../compiler/native/bridge.mtq). The `mitq install webview` command works offline and registers the built-in package in the user's directory. If webview 1.0.0 was already included, reinstalling is not needed. The engine loads when the first window opens. Graphics libraries are not needed for console scripts.

| System | How to open a window |
|---|---|
| Windows x64 | Leave `WebView2Loader.dll` from dist and both licensing text files next to `mitq.exe`. [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) is required. |
| macOS Intel and Apple Silicon | MITQ Native calls AppKit and WKWebView directly through the Objective-C runtime. Run from a graphical session. Mac builds are experimental. The ad hoc signature is for local runs and does not replace Developer ID and notarization. |
| Linux x64 and ARM64 | A glibc system loader, GTK 3, WebKitGTK 4.1 or 4.0 and an X11 or Wayland graphical session are required. |

On Ubuntu 24.04 you can run `sudo apt install libwebkit2gtk-4.1-0` for the system engine. Package names may differ on other distributions.

On Linux MITQ calls GTK and WebKitGTK directly. [The GTK and WebKitGTK handlers](../compiler/native/linux.mtq) run in the MITQ process. When a window opens, MITQ loads `libgtk-3.so.0` and looks for `libwebkit2gtk-4.1.so.0`, then `libwebkit2gtk-4.0.so.37`. No separate GJS process starts. The page's own JavaScript runs in WebKit. GTK and WebKitGTK load when the first window opens. GJS and GObject Introspection bindings are not required. The `mitq install webview` command registers the MITQ package and does not install OS libraries.

If the message `WebView requires an X11 or Wayland display` appears at startup, run the application in a graphical session. For tests without a physical display you can use `xvfb-run -a mitq examples/desktop/main.mtq`. The application stays open until the window closes.

Try `mitq examples/desktop/main.mtq` for a timer or `mitq examples/desk/main.mtq` for a small desktop. See [native builds](build.md) to distribute the application.

### Moving to another computer

Run `mitq build main.mtq` and hand the recipient the [ready application](build.md) for their OS and architecture. Packages are included in the build. WebView still needs the system engine and a graphical session.

Application windows use system web engines with their own processes. On Windows WebView2 profile data is stored in the WebView2 subdirectory of the `MITQ_HOME` directory. For different applications that need independent profiles, use different `MITQ_HOME` directories.

## Package management

| Command | Action |
|---|---|
| `mitq install db` | Registers [SQLite and PostgreSQL](../examples/database/README.md). SQLite and libpq libraries load on connection |
| `mitq install auth` | Installs [password checking and JWT issuing](../examples/backend/README.md) without downloading. On Linux glibc and libcrypto.so.3 are required |
| `mitq install http` | Installs [the HTTP API with Bearer authorization](../examples/backend/README.md) without downloading. [External HTTPS access](../examples/backend/SERVER.md) |
| `mitq install webview` | Registers the native library without downloading |
| `mitq install examples/packages/geometry.mtq` | Checks and copies a single-file library |
| `mitq install https://example.org/geometry.mtq` | Sample download command. Specify a real direct HTTPS link to your file. System curl is used |
| `mitq list` | Shows installed packages |
| `mitq remove geometry` | Removes the installed copy of geometry |
| `mitq remove webview` | Disables importing webview. Does not remove the system engine or profile data |

Packages are available from all projects of the current user. The default path is `%USERPROFILE%\.mitq` on Windows and `~/.mitq` on other OSes. To isolate a project, set `MITQ_HOME` to an absolute path to a separate folder before installing and running. In PowerShell you can run `$env:MITQ_HOME = "$PWD\.mitq"`.

For downloads from a private HTTPS server you can set `MITQ_CA_BUNDLE` to the path of a trusted CA certificate file in PEM format. For ordinary addresses leave the variable unset. Direct HTTPS links use the system curl: Unix uses `/usr/bin/curl`; Windows uses curl.exe from the system directory. The file limit is 1 MiB.

There is no public registry or version resolution yet. The short names webview, http, auth and db are available. To install other libraries you need a path or an HTTPS link. Install them only from trusted sources and review third-party code before installing it. Syntax is checked; package signatures are not verified. Reinstalling an identical copy is allowed. To replace a different version, first remove the old one with `mitq remove name`.

## Local module

The `.mtq` file next to the main script is imported with the same `import` without installation. The file name becomes the module name; the name rules are the same as for a package. A local file takes priority over an installed package with the same name, and `webview` remains built-in only.

```mitq
// sum.mtq
fn sum(a, b) {
    return a + b
}
```

```mitq
// main.mtq
import sum

print sum.sum(1, 2)
```

Run `mitq examples/check/main.mtq` — it prints 3. A module allows `fn`, `record` and `variant` declarations. Executable statements at the top level and nested imports are not supported. The file is searched in the folder of the running script, and when reading from standard input, in the current folder. The `mitq build` command includes modules in the ready file.

## Records in modules

Save the [record](guide.md#records) and a function in `models.mtq`.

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

Run `mitq main.mtq` to print `Ani Guest`. [Pattern matching rules](guide.md#variants-and-match)

## Your own library

The file name becomes the package name. Use up to 64 characters from a–z, digits and underscores, with no digit at the start. Reserved words and `webview` are reserved names. One UTF-8 file up to 1 MiB is supported, containing only function, record and variant declarations. Nested imports are not supported.

The [geometry.mtq](../examples/packages/geometry.mtq) example contains two functions. After `mitq install examples/packages/geometry.mtq`, save this script in a separate file.

```mitq
import geometry

print geometry.distanceSquared(3, 4)
calculate = geometry.square
print calculate(6)
```

The expected output is 25 and 36. The import is written outside functions and before the first reference to the package. Inside a package, neighboring functions can be called by name. In the main file, put the package name before the dot. When you change the source, reinstall the library.
