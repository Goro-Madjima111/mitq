# Calling MITQ from JavaScript

[Русский](bridge.md) · [WebView setup](packages.en.md)

Run `mitq install webview` once and save these two files together. Start with `mitq main.mtq`. The [estimate example](../examples/estimate/main.mtq) also demonstrates events.

## main.mtq

```mitq
import webview
fn multiply(a, b) {
    result = a * b
    webview.emit("calculated", [a, b])
    return result
}
webview.bind("multiply", multiply)
webview.file("MITQ", "index.html")
```

## index.html

```html
<!doctype html>
<meta charset="utf-8">
<button disabled>Multiply</button>
<span></span> <output></output>
<script>
function start() {
  const button = document.querySelector("button")
  const output = document.querySelector("output")
  const off = mitq.on("calculated", ([a, b]) => {
    document.querySelector("span").textContent = a + " × " + b + " = "
  })
  window.addEventListener("pagehide", off, {once: true})
  button.onclick = async () => {
    try { output.textContent = await mitq.call("multiply", 6, 7) }
    catch (error) { output.textContent = error.message }
  }
  button.disabled = false
}
if (window.mitq) start()
else window.addEventListener("mitq-ready", start, {once: true})
</script>
```

## Calls, events and limits

To register a [typed handler](guide.en.md#optional-function-types), add `webview.bind("double", fn(x: number): number { return x * 2 })` before opening the window. Calling `await mitq.call("double", 21)` returns 42. Passing the string `"21"` or returning a value of the wrong type rejects the Promise. Handle the error with `try/catch`. Annotations leave the supported message formats unchanged.

A handler can retain state between JavaScript calls. Add this code after `import webview` and before opening the window.

```mitq
fn counter(n) {
    return fn(step = 1) { n += step return n }
}
webview.bind("next", counter(0))
```

In that window, `await mitq.call("next")` returns 1 and then `await mitq.call("next", 3)` returns 4. Register a new [closure](guide.en.md#lexical-closures) with `counter(0)` to start from zero in the next window.

For a short handler, register an [anonymous function](guide.en.md#anonymous-functions) with `webview.bind("double", fn(x) { return x * 2 })` before `webview.file`. In JavaScript, `await mitq.call("double", 21)` returns `42`. The handler runs in MITQ and the page receives its result.

Bind functions before opening the window. Bindings apply to the next window and must be registered again for later windows. Only expose functions you intend every script on the page to call. Validate arguments in MITQ and use `textContent` to display text. The bridge attaches on the first load of a trusted local file or inline page. Reopen the window after a page reload. Remote URL windows cannot call MITQ.

`mitq.call` returns a Promise. Supply all required arguments. You may omit trailing [default parameters](guide.en.md#default-parameters). If you change the declaration above to `fn multiply(a, b = 2)`, then `await mitq.call("multiply", 6)` returns `12`. An explicit `null` is passed as a value. Calls time out after 30 seconds. Supported values include strings, finite numbers, booleans, `null` and nested arrays. A function without a result returns JavaScript `null`. Objects, functions and `undefined` cannot cross the bridge.

Call `webview.emit` inside the handler. On success, events arrive in order before the Promise resolves. Failed calls discard pending events. `mitq.on` returns an unsubscribe function. Handlers run on the UI thread. Keep them short and avoid interactive input, nested windows or new bindings. Each call has a budget of 2 million loop and call checks and 64 MiB of requested allocations. Encoded messages are limited to 1 MiB and a nesting depth of 32 including protocol arrays.
