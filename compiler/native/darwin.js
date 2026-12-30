// JavaScript for Automation hosts the Cocoa event loop and WKWebView.
ObjC.import("Cocoa");
ObjC.import("WebKit");
function run() {
    const input = $.NSFileHandle.fileHandleWithStandardInput;
    const output = $.NSFileHandle.fileHandleWithStandardOutput;
    function send(str) { output.writeData($(str+"\n").dataUsingEncoding($.NSUTF8StringEncoding)); }
    let buffered = "";
    function read() {
        while (buffered.indexOf("\n")<0) {
            const data = input.availableData;
            if (!data.length) throw Error("MITQ disconnected");
            buffered += ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data,$.NSUTF8StringEncoding));
        }
        const pos = buffered.indexOf("\n");
        const line = buffered.slice(0,pos);
        buffered = buffered.slice(pos+1);
        return decodeURIComponent(line);
    }
    const app = $.NSApplication.sharedApplication;
    app.setActivationPolicy(0);
    send("ready");
    const mode = +read(), title = read(), content = read(), width = +read(), height = +read(), client = read();
    const rect = $.NSMakeRect(0,0,width,height);
    const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(rect,15,2,false);
    win.releasedWhenClosed = false;
    win.title = title;
    const config = $.WKWebViewConfiguration.alloc.init;
    const view = $.WKWebView.alloc.initWithFrameConfiguration(rect,config);
    const url = mode===7 ? $.NSURL.fileURLWithPath(content).standardizedURL : $.NSURL.URLWithString(mode===6?"about:blank":content);
    const expected = ObjC.unwrap(url.absoluteString);
    let injected = false;
    function trusted() { return mode!==8 && ObjC.unwrap(view.URL.absoluteString)===expected; }
    ObjC.registerSubclass({
        name: "MITQWindowDelegate",
        protocols: ["WKScriptMessageHandler","WKNavigationDelegate","WKUIDelegate","NSWindowDelegate"],
        methods: {
            "userContentController:didReceiveScriptMessage:": {
                types: ["void",["id","id"]],
                implementation: function(manager,m) {
                    if (!injected || !m.frameInfo.isMainFrame || !trusted()) return;
                    const packet = ObjC.unwrap(m.body);
                    if (typeof packet!=="string" || packet.length>1048576 || !/^[\x20-\x7e]+$/.test(packet)) return;
                    send(packet);
                    const js = read();
                    if (js && trusted()) view.evaluateJavaScriptCompletionHandler(js,null);
                }
            },
            "webView:didFinishNavigation:": {
                types: ["void",["id","id"]],
                implementation: function(v,nav) {
                    if (client && !injected && trusted()) {
                        injected = true;
                        v.evaluateJavaScriptCompletionHandler(client,null);
                    }
                }
            },
            "webViewDidClose:": {types:["void",["id"]],implementation:function(v){win.close;}},
            "windowWillClose:": {types:["void",["id"]],implementation:function(n){app.stop(null);}}
        }
    });
    const delegate = $.MITQWindowDelegate.alloc.init;
    if (client && mode!==8) config.userContentController.addScriptMessageHandlerName(delegate,"mitq");
    view.navigationDelegate = delegate;
    view.UIDelegate = delegate;
    win.delegate = delegate;
    win.contentView = view;
    win.center;
    win.makeKeyAndOrderFront(null);
    app.activateIgnoringOtherApps(true);
    if (mode===6) view.loadHTMLStringBaseURL(content,null);
    else if (mode===7) view.loadFileURLAllowingReadAccessToURL(url,url.URLByDeletingLastPathComponent);
    else view.loadRequest($.NSURLRequest.requestWithURL(url));
    app.run;
}
