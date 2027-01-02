import Cocoa
import WebKit

struct LauncherConfig {
    let nodePath: String
    let projectRoot: String
    let port: Int
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var serverProcess: Process?
    private var config: LauncherConfig!
    private var didStartServer = false
    private var hasLoadedApp = false
    private var downloadHandlerObj: AnyObject?

    func applicationDidFinishLaunching(_ notification: Notification) {
        config = loadConfig()
        buildMainMenu()
        buildWindow()
        NSApp.activate(ignoringOtherApps: true)
        showLoadingScreen()
        bootAndLoad()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            window.makeKeyAndOrderFront(nil)
        }
        NSApp.activate(ignoringOtherApps: true)
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
        }
        if didStartServer {
            let pidPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("latrl-server.pid")
            if let raw = try? String(contentsOfFile: pidPath, encoding: .utf8),
               let pid = Int32(raw.trimmingCharacters(in: .whitespacesAndNewlines)),
               pid > 0 {
                kill(pid, SIGTERM)
                try? FileManager.default.removeItem(atPath: pidPath)
            }
        }
    }

    private func loadConfig() -> LauncherConfig {
        var nodePath = "/opt/homebrew/bin/node"
        var projectRoot = (NSHomeDirectory() as NSString).appendingPathComponent("latrl")
        var port = 3000

        if let cfgPath = Bundle.main.path(forResource: "launcher-config", ofType: "json"),
           let data = FileManager.default.contents(atPath: cfgPath),
           let obj = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any] {
            if let n = obj["nodePath"] as? String, !n.isEmpty { nodePath = n }
            if let r = obj["projectRoot"] as? String, !r.isEmpty { projectRoot = r }
            if let p = obj["port"] as? Int, p > 0 { port = p }
        }

        if !FileManager.default.isExecutableFile(atPath: nodePath) {
            for candidate in ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"] {
                if FileManager.default.isExecutableFile(atPath: candidate) {
                    nodePath = candidate
                    break
                }
            }
        }

        return LauncherConfig(nodePath: nodePath, projectRoot: projectRoot, port: port)
    }

    private func buildMainMenu() {
        let mainMenu = NSMenu()

        // App menu
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu(title: "LATRL")
        appMenu.addItem(
            withTitle: "About LATRL",
            action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)),
            keyEquivalent: ""
        )
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(
            withTitle: "Hide LATRL",
            action: #selector(NSApplication.hide(_:)),
            keyEquivalent: "h"
        )
        let hideOthersItem = appMenu.addItem(
            withTitle: "Hide Others",
            action: #selector(NSApplication.hideOtherApplications(_:)),
            keyEquivalent: "h"
        )
        hideOthersItem.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(
            withTitle: "Show All",
            action: #selector(NSApplication.unhideAllApplications(_:)),
            keyEquivalent: ""
        )
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(
            withTitle: "Quit LATRL",
            action: #selector(NSApplication.terminate(_:)),
            keyEquivalent: "q"
        )
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        // Edit menu (required for Cmd+C / Cmd+V / Cmd+X / Cmd+A / Cmd+Z in WKWebView)
        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        // View menu
        let viewMenuItem = NSMenuItem()
        let viewMenu = NSMenu(title: "View")
        viewMenu.addItem(withTitle: "Reload", action: #selector(reloadPage), keyEquivalent: "r")
        viewMenu.addItem(NSMenuItem.separator())
        viewMenu.addItem(withTitle: "Actual Size", action: #selector(resetZoom), keyEquivalent: "0")
        viewMenu.addItem(withTitle: "Zoom In", action: #selector(zoomIn), keyEquivalent: "=")
        viewMenu.addItem(withTitle: "Zoom Out", action: #selector(zoomOut), keyEquivalent: "-")
        viewMenu.addItem(NSMenuItem.separator())
        let fullScreenItem = viewMenu.addItem(
            withTitle: "Enter Full Screen",
            action: #selector(NSWindow.toggleFullScreen(_:)),
            keyEquivalent: "f"
        )
        fullScreenItem.keyEquivalentModifierMask = [.control, .command]
        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        // Window menu
        let windowMenuItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(
            withTitle: "Minimize",
            action: #selector(NSWindow.performMiniaturize(_:)),
            keyEquivalent: "m"
        )
        windowMenu.addItem(
            withTitle: "Zoom",
            action: #selector(NSWindow.performZoom(_:)),
            keyEquivalent: ""
        )
        windowMenu.addItem(NSMenuItem.separator())
        windowMenu.addItem(
            withTitle: "Close Window",
            action: #selector(NSWindow.performClose(_:)),
            keyEquivalent: "w"
        )
        windowMenuItem.submenu = windowMenu
        mainMenu.addItem(windowMenuItem)

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
    }

    private func buildWindow() {
        let webConfig = WKWebViewConfiguration()
        webConfig.websiteDataStore = WKWebsiteDataStore.default()
        webConfig.preferences.javaScriptCanOpenWindowsAutomatically = true

        webView = WKWebView(frame: .zero, configuration: webConfig)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsMagnification = true
        #if compiler(>=5.8)
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }
        #endif

        let style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable]
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
            styleMask: style,
            backing: .buffered,
            defer: false
        )
        window.title = "LATRL"
        window.minSize = NSSize(width: 820, height: 560)
        window.isReleasedWhenClosed = false
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("LATRLMainWindow")
        window.makeKeyAndOrderFront(nil)
    }

    private func showLoadingScreen() {
        let html = """
        <!doctype html>
        <html lang="en">
        <head>
        <meta charset="UTF-8" />
        <style>
          :root { color-scheme: light dark; }
          body {
            margin: 0; height: 100vh; display: grid; place-items: center;
            font-family: -apple-system, BlinkMacSystemFont, sans-serif;
            background: #ffffff; color: #0f172a;
          }
          @media (prefers-color-scheme: dark) {
            body { background: #0a101e; color: #f1f5f9; }
            .sub { color: #94a3b8; }
          }
          .wrap { text-align: center; }
          .brand { font-size: 16px; font-weight: 700; letter-spacing: 0.14em; margin-bottom: 10px; }
          .sub { font-size: 13px; color: #64748b; }
        </style>
        </head>
        <body>
          <div class="wrap">
            <div class="brand">LATRL</div>
            <div class="sub">Starting local workspace…</div>
          </div>
        </body>
        </html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    private func showErrorScreen(summary: String) {
        let logPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("latrl-server.log")
        let logText = (try? String(contentsOfFile: logPath, encoding: .utf8)) ?? ""
        let trimmedLog = String(logText.suffix(2400))
        let safeSummary = escapeHtml(summary)
        let safeRoot = escapeHtml(config.projectRoot)
        let safeLog = escapeHtml(trimmedLog)
        let html = """
        <!doctype html>
        <html lang="en">
        <head>
        <meta charset="UTF-8" />
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #f5f7fb; color: #0f172a; margin: 0; padding: 36px; }
          .card { max-width: 640px; margin: 0 auto; background: #fff; border: 1px solid #d9e2ef; border-radius: 16px; padding: 24px 28px; }
          h1 { font-size: 18px; margin: 0 0 8px; }
          p { font-size: 14px; line-height: 1.55; color: #475569; margin: 0 0 14px; }
          code { background: #edf2fa; color: #1f4ca3; padding: 2px 6px; border-radius: 6px; font-size: 12.5px; }
          pre { background: #0f172a; color: #e2e8f0; border-radius: 10px; padding: 14px; overflow-x: auto; font-size: 12px; white-space: pre-wrap; word-break: break-word; }
        </style>
        </head>
        <body>
          <div class="card">
            <h1>LATRL could not start its local server</h1>
            <p>\(safeSummary)</p>
            <p>Press <strong>⌘R</strong> to retry, or open Terminal in <code>\(safeRoot)</code> and run <code>npm run dev</code> to check for errors.</p>
            \(safeLog.isEmpty ? "" : "<pre>\(safeLog)</pre>")
          </div>
        </body>
        </html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    private func escapeHtml(_ str: String) -> String {
        return str
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    private func checkHealth(completion: @escaping (Bool) -> Void) {
        guard let url = URL(string: "http://127.0.0.1:\(config.port)/api/health") else {
            completion(false)
            return
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 0.8
        req.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData

        let task = URLSession.shared.dataTask(with: req) { _, response, error in
            let ok = error == nil && (response as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async {
                completion(ok)
            }
        }
        task.resume()
    }

    private func startLocalServer() {
        let runnerPath = (config.projectRoot as NSString).appendingPathComponent("scripts/run-server.mjs")
        guard FileManager.default.fileExists(atPath: runnerPath) else {
            showErrorScreen(summary: "Could not find LATRL server files in \(config.projectRoot).")
            return
        }

        let exitPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("latrl-server.exit")
        try? FileManager.default.removeItem(atPath: exitPath)

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: config.nodePath)
        proc.arguments = [runnerPath]
        proc.currentDirectoryURL = URL(fileURLWithPath: config.projectRoot)

        var env = ProcessInfo.processInfo.environment
        let nodeBinDir = (config.nodePath as NSString).deletingLastPathComponent
        let currentPath = env["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin"
        env["PATH"] = "\(nodeBinDir):/opt/homebrew/bin:/usr/local/bin:\(currentPath)"
        env["TMPDIR"] = NSTemporaryDirectory()
        env["PORT"] = String(config.port)
        env["LATRL_NO_OPEN"] = "1"
        proc.environment = env
        proc.standardInput = FileHandle.nullDevice
        proc.standardOutput = FileHandle.nullDevice
        proc.standardError = FileHandle.nullDevice

        do {
            try proc.run()
            serverProcess = proc
            didStartServer = true
        } catch {
            showErrorScreen(summary: "Could not launch Node.js at \(config.nodePath): \(error.localizedDescription)")
        }
    }

    private func bootAndLoad() {
        checkHealth { [weak self] ready in
            guard let self = self else { return }
            if ready {
                self.loadAppUrl()
                return
            }
            self.startLocalServer()
            self.pollUntilReady(attemptsLeft: 100)
        }
    }

    private func pollUntilReady(attemptsLeft: Int) {
        if attemptsLeft <= 0 {
            showErrorScreen(summary: "The local LATRL server took too long to respond on port \(config.port).")
            return
        }
        let exitPath = (NSTemporaryDirectory() as NSString).appendingPathComponent("latrl-server.exit")
        if FileManager.default.fileExists(atPath: exitPath) {
            let code = (try? String(contentsOfFile: exitPath, encoding: .utf8))?
                .trimmingCharacters(in: .whitespacesAndNewlines) ?? "1"
            showErrorScreen(summary: "The local LATRL server exited early (code \(code)).")
            return
        }

        checkHealth { [weak self] ready in
            guard let self = self else { return }
            if ready {
                self.loadAppUrl()
                return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                self?.pollUntilReady(attemptsLeft: attemptsLeft - 1)
            }
        }
    }

    private func loadAppUrl() {
        guard let url = URL(string: "http://localhost:\(config.port)") else { return }
        hasLoadedApp = true
        webView.load(URLRequest(url: url))
    }

    @objc private func reloadPage() {
        if hasLoadedApp {
            webView.reload()
        } else {
            showLoadingScreen()
            bootAndLoad()
        }
    }

    @objc private func resetZoom() {
        if #available(macOS 11.0, *) {
            webView.pageZoom = 1.0
        } else {
            webView.magnification = 1.0
        }
    }

    @objc private func zoomIn() {
        if #available(macOS 11.0, *) {
            webView.pageZoom = min(2.0, webView.pageZoom + 0.1)
        } else {
            webView.magnification = min(2.0, webView.magnification + 0.1)
        }
    }

    @objc private func zoomOut() {
        if #available(macOS 11.0, *) {
            webView.pageZoom = max(0.7, webView.pageZoom - 0.1)
        } else {
            webView.magnification = max(0.7, webView.magnification - 0.1)
        }
    }

    private func isLocalAppUrl(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased() else { return true }
        if scheme == "about" || scheme == "blob" || scheme == "data" {
            return true
        }
        if scheme == "http" || scheme == "https" {
            let host = (url.host ?? "").lowercased()
            return host == "localhost" || host == "127.0.0.1"
        }
        return false
    }

    // MARK: - WKNavigationDelegate

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        #if compiler(>=5.4)
        if #available(macOS 11.3, *), navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        #endif

        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        if isMainFrame, let url = navigationAction.request.url, !isLocalAppUrl(url) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }

        decisionHandler(.allow)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if !navigationResponse.canShowMIMEType {
            #if compiler(>=5.4)
            if #available(macOS 11.3, *) {
                decisionHandler(.download)
                return
            }
            #endif
        }
        decisionHandler(.allow)
    }

    #if compiler(>=5.4)
    @available(macOS 11.3, *)
    private func getDownloadHandler() -> DownloadHandler {
        if let existing = downloadHandlerObj as? DownloadHandler {
            existing.window = window
            return existing
        }
        let handler = DownloadHandler(window: window)
        downloadHandlerObj = handler
        return handler
    }

    @available(macOS 11.3, *)
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = getDownloadHandler()
    }

    @available(macOS 11.3, *)
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = getDownloadHandler()
    }
    #endif

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let pageTitle = webView.title, !pageTitle.isEmpty {
            window.title = pageTitle
        }
    }

    // MARK: - WKUIDelegate

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if isLocalAppUrl(url) {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "LATRL"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.beginSheetModal(for: window) { _ in
            completionHandler()
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "LATRL"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn)
        }
    }
}

#if compiler(>=5.4)
@available(macOS 11.3, *)
final class DownloadHandler: NSObject, WKDownloadDelegate {
    weak var window: NSWindow?

    init(window: NSWindow?) {
        self.window = window
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename.isEmpty ? "latrl-export" : suggestedFilename
        panel.canCreateDirectories = true
        if let win = window {
            panel.beginSheetModal(for: win) { result in
                completionHandler(result == .OK ? panel.url : nil)
            }
        } else {
            let result = panel.runModal()
            completionHandler(result == .OK ? panel.url : nil)
        }
    }
}
#endif

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
