import AppKit
import WebKit

// A local WebKit window for this Mac. Browser-installed PWAs use the same production build.
let test = CommandLine.arguments.contains("--self-test")
let port = test ? 4179 : 4173
let origin = URL(string: "http://127.0.0.1:\(port)/")!
let resources = Bundle.main.resourceURL!
let portable = resources.appendingPathComponent("dist/River-Poker.html")

@MainActor
final class PokerApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var table: WKWebView!
    private var server: Process?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.applicationNameForUserAgent = "RiverPokerMac/1"
        if test { config.websiteDataStore = .nonPersistent() }
        table = WKWebView(frame: .zero, configuration: config)
        table.navigationDelegate = self
        table.uiDelegate = self
        table.underPageBackgroundColor = NSColor(red: 0.09, green: 0.07, blue: 0.06, alpha: 1)
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        let rect = NSRect(x: 0, y: 0, width: min(screen.width * 0.94, 1380), height: min(screen.height - 70, 900))
        window = NSWindow(contentRect: rect, styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = table
        window.contentMinSize = NSSize(width: 820, height: 630)
        window.title = "River Poker"
        window.appearance = NSAppearance(named: .darkAqua)
        window.center()
        if !test {
            window.setFrameAutosaveName("RiverPokerTable")
            window.makeKeyAndOrderFront(nil)
            menu()
            NSApp.activate(ignoringOtherApps: true)
        }
        Task {
            if await connect() {
                table.load(URLRequest(url: origin))
            } else {
                offline()
            }
            if test { await checkTable() }
        }
    }

    private func menu() {
        let bar = NSMenu()
        let app = NSMenu()
        bar.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = app
        app.addItem(withTitle: "退出 River Poker", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = NSMenu(title: "编辑")
        bar.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = edit
        for (title, action, key) in [("剪切","cut:","x"), ("复制","copy:","c"), ("粘贴","paste:","v"), ("全选","selectAll:","a")] {
            edit.addItem(withTitle: title, action: Selector(action), keyEquivalent: key)
        }
        let view = NSMenu(title: "窗口")
        bar.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = view
        view.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        view.addItem(withTitle: "关闭", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.mainMenu = bar
    }

    private func available() async -> Bool {
        let url = origin.appendingPathComponent("manifest.webmanifest")
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 1)
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              response.url == url, response.mimeType == "application/manifest+json",
              let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return false }
        return info["short_name"] as? String == "River Poker"
    }

    private func connect() async -> Bool {
        // An existing pnpm start may be hosting other players. Never stop that process.
        if await available() { return true }
        let path = try? String(contentsOf: resources.appendingPathComponent("node-path.txt"), encoding: .utf8)
        let paths = [path ?? "", "~/.volta/bin/node", "/opt/homebrew/bin/node", "/usr/local/bin/node"]
        guard let executable = paths.map({ ($0 as NSString).expandingTildeInPath })
                .first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else { return false }
        let child = Process()
        child.executableURL = URL(fileURLWithPath: executable)
        child.currentDirectoryURL = resources
        child.arguments = ["rooms.cjs"]
        var env = ProcessInfo.processInfo.environment
        env["PORT"] = String(port)
        env["RIVER_TLS_KEY"] = nil
        env["RIVER_TLS_CERT"] = nil
        child.environment = env
        do { try child.run() } catch { return false }
        server = child
        for _ in 0..<40 {
            try? await Task.sleep(nanoseconds: 75_000_000)
            if await available() { return true }
            if !child.isRunning { break }
        }
        return false
    }

    private func offline() {
        window.title = "River Poker · 本地离线版"
        table.loadFileURL(portable, allowingReadAccessTo: portable)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled && window.title == "River Poker" { offline() }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload && url.scheme == "blob" { return decisionHandler(.download) }
        decisionHandler(url == portable || url.absoluteString.hasPrefix(origin.absoluteString) ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "river-poker.json"
        panel.allowedContentTypes = [.json]
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.url : nil) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }

    private func checkTable() async {
        // Isolated non-persistent WebKit store, no user games or browser data.
        for _ in 0..<100 {
            let script = """
            !!(document.querySelector('#seats .portrait') && document.querySelector('footer button')
              && document.querySelector('#voice:not([hidden]) .voice-quick')
              && document.querySelectorAll('[data-phrase]').length === 25 && document.styleSheets.length)
            """
            if let visible = try? await table.evaluateJavaScript(script) as? Bool, visible {
                print("River Poker ready", table.url?.scheme ?? "", server?.isRunning == true ? "embedded" : "external")
                NSApp.terminate(nil)
                return
            }
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
        if server?.isRunning == true { server?.terminate() }
        print("River Poker failed to load")
        exit(1)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        if server?.isRunning == true { server?.terminate() }
    }
}

MainActor.assumeIsolated {
    let application = NSApplication.shared
    let delegate = PokerApp()
    application.delegate = delegate
    application.setActivationPolicy(test ? .accessory : .regular)
    withExtendedLifetime(delegate) { application.run() }
}
