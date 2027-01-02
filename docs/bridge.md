# Calling MITQ from JavaScript

[Русский](bridge.ru.md) · [WebView setup](packages.md)

Run `mitq install webview` once and save these two files together. Start with `mitq main.mtq`. The [estimate example](../examples/estimate/main.mtq) also demonstrates events.

To run the [estimate calculator](../examples/estimate/main.mtq), run the following from the project root.

```sh
mitq install webview
mitq examples/estimate/main.mtq
```

Set the discount and press "Рассчитать" (Calculate). The [JavaScript](../examples/estimate/app.js) passes the project name and an array of numbers to the `estimate` function. It returns the total for the card and sends a `calculated` event for the history. With a 50% discount for 32 hours at 2 500 ₽ the result is 40 000 ₽.

## main.mtq

Create two files side by side. Register the function before opening the window. The second argument of `bind` is a function name without parentheses or an [anonymous function](guide.md#anonymous-functions).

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

Wait for the bridge to become ready. MITQ adds the `window.mitq` object automatically when the page loads.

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

After pressing the button, "6 × 7 = 42" appears. When the file is opened in an ordinary browser, the button stays disabled.

## Calls, events and limits

To register a [typed handler](guide.md#optional-function-types), add `webview.bind("double", fn(x: number): number { return x * 2 })` before opening the window. Calling `await mitq.call("double", 21)` returns 42. Passing the string `"21"` or returning a value of the wrong type rejects the Promise. Handle the error with `try/catch`. Runtime errors arrive in `catch`. Annotations leave the supported message formats unchanged.

A handler can retain state between JavaScript calls. Add this code after `import webview` and before opening the window.

```mitq
fn counter(n) {
    return fn(step = 1) { n += step return n }
}
webview.bind("next", counter(0))
```

In that window, `await mitq.call("next")` returns 1 and then `await mitq.call("next", 3)` returns 4. Register a new [closure](guide.md#lexical-closures) with `counter(0)` to start from zero in the next window.

For a short handler, register an [anonymous function](guide.md#anonymous-functions) with `webview.bind("double", fn(x) { return x * 2 })` before `webview.file`. In JavaScript, `await mitq.call("double", 21)` returns `42`. The handler runs in MITQ and the page receives its result.

Bind functions before opening the window. Bindings apply to the next window and must be registered again for later windows. A binding opens access only to the named user function. Only expose functions you intend every script on the page to call. Validate arguments in MITQ and use `textContent` to display text. The bridge attaches on the first load of a trusted local file or inline page. Reopen the window after a page reload. Remote URL windows cannot call MITQ.

`mitq.call` returns a Promise. Supply all required arguments. You may omit trailing [default parameters](guide.md#default-parameters). If you change the declaration above to `fn multiply(a, b = 2)`, then `await mitq.call("multiply", 6)` returns `12`. An explicit `null` is passed as a value. JavaScript `null` corresponds to MITQ `null` and can be checked with `value == null`. Calls time out after 30 seconds. Supported values include strings, finite numbers, booleans, `null` and nested arrays. A function without a result returns JavaScript `null`. Objects, functions and `undefined` cannot cross the bridge.

Call `webview.emit` inside the handler. On success, events arrive in order before the Promise resolves. Failed calls discard pending events. `mitq.on` returns an unsubscribe function. Handlers run on the UI thread. Keep them short and avoid interactive input, nested windows or new bindings. Each call has a budget of 2 million loop and call checks and 64 MiB of requested allocations. Encoded messages are limited to 1 MiB and a nesting depth of 32 including protocol arrays.

## Access to functions

Use only trusted pages and scripts. Any script on the page can call the available functions. Validate arguments in MITQ and display text through `textContent`. The bridge attaches on the first load of `webview.file` or `webview.html`. After a page reload, open the window again. In `webview.url`, access to MITQ is disabled.

[Installation and system requirements](packages.md)
