// Installed in the main document once, after the trusted page finishes loading.
(token => {
  "use strict";
  if (window !== window.top || (location.protocol !== "file:" && location.href !== "about:blank")) return;
  const pipe = window.chrome?.webview ?? window.webkit?.messageHandlers?.mitq;
  if (!pipe) return;
  const pending = new Map(), listeners = new Map();
  let sequence = 0;
  function encode(value, depth = 0) {
    if (depth > 32) throw new RangeError("MITQ: nesting limit");
    if (value === null || typeof value === "boolean" || Number.isFinite(value)) return value;
    if (typeof value === "string") return encodeURIComponent(value);
    if (Array.isArray(value)) return Array.from(value, x => encode(x, depth + 1));
    throw new TypeError("MITQ expects strings, finite numbers, booleans, null or arrays");
  }
  const decode = v => Array.isArray(v) ? v.map(decode) : typeof v === "string" ? decodeURIComponent(v) : v;
  const api = Object.freeze({
    async call(name, ...args) {
      if (typeof name !== "string") throw new TypeError("MITQ expects a function name");
      const id = ++sequence;
      const packet = token + ":" + id + ":" + JSON.stringify(encode([name,args]));
      if (packet.length > 1048576) throw new RangeError("MITQ: message too large");
      return new Promise((resolve,reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error("MITQ: timeout"));
        }, 30000);
        pending.set(id, {resolve,reject,timer});
        try { pipe.postMessage(packet); }
        catch (e) { clearTimeout(timer); pending.delete(id); reject(e); }
      });
    },
    on(name, listener) {
      if (typeof listener !== "function") throw new TypeError("Expected a listener");
      if (!listeners.has(name)) listeners.set(name,new Set());
      const group = listeners.get(name);
      group.add(listener);
      return () => group.delete(listener);
    }
  });
  Object.defineProperty(window,"__mitq_"+token,{value(id,ok,result,events) {
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);
    clearTimeout(task.timer);
    try {
      if (!ok) throw new Error(decode(result));
      const data = decode(result);
      for (const [event,value] of decode(events)) {
        for (const fn of [...(listeners.get(event) || [])]) {
          try { fn(value); } catch(e) { console.error(e); }
        }
      }
      task.resolve(data);
    } catch(e) { task.reject(e); }
  }});
  Object.defineProperty(window,"mitq",{value:api});
  window.dispatchEvent(new Event("mitq-ready"));
})
