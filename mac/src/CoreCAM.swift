// CoreCAM for macOS
// A native window around the CoreCAM page, with native Save, Print, Open and deployed settings.
import Cocoa
import WebKit
import UniformTypeIdentifiers

@main
@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    var window: NSWindow!
    var webView: WKWebView!
    var pageReady = false
    var pendingFiles: [URL] = []
    let settingsKey = "corecam.settings.v2"
    var lastFolder: URL?

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()

        // settings saved by the app, and the settings file IT may have deployed for every user of this Mac
        let saved = UserDefaults.standard.string(forKey: settingsKey)
        let sitePath = "/Library/Application Support/CoreCAM/settings.json"
        let site = try? String(contentsOfFile: sitePath, encoding: .utf8)
        let bootstrap = "window.__ccNative = { settings: \(saved.map { jsString($0) } ?? "null") }; window.__ccSite = \(site.map { jsString($0) } ?? "null");"
        let content = WKUserContentController()
        content.addUserScript(WKUserScript(source: bootstrap, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.addScriptMessageHandler(self, contentWorld: .page, name: "cc")

        let config = WKWebViewConfiguration()
        config.userContentController = content
        config.websiteDataStore = .default()

        webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.allowsMagnification = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1400, height: 880),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "CoreCAM"
        window.minSize = NSSize(width: 900, height: 600)
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("CoreCAMMainWindow")
        window.makeKeyAndOrderFront(nil)

        if let url = Bundle.main.url(forResource: "index", withExtension: "html") {
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // DXF files dropped on the Dock icon or opened with "Open With"
    func application(_ application: NSApplication, open urls: [URL]) {
        pendingFiles.append(contentsOf: urls)
        if pageReady { openPending() }
    }

    func openPending() {
        guard let url = pendingFiles.first else { return }
        pendingFiles.removeAll()
        var contents = try? String(contentsOf: url, encoding: .utf8)
        if contents == nil { contents = try? String(contentsOf: url, encoding: .isoLatin1) }
        guard let text = contents else { showError("Could not read \(url.lastPathComponent)."); return }
        webView.evaluateJavaScript("window.__ccOpen && window.__ccOpen(\(jsString(text)), \(jsString(url.lastPathComponent)));", completionHandler: nil)
    }

    // MARK: JavaScript bridge: window.webkit.messageHandlers.cc.postMessage({...}) returns a Promise
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "Bad message"); return
        }
        switch action {
        case "saveMany":
            let files = (body["files"] as? [[String: Any]]) ?? []
            let panel = NSOpenPanel()
            panel.title = "Choose where to save your files"
            panel.prompt = "Save Here"
            panel.message = files.count == 1 ? "Your file will be saved in this folder." : "Your \(files.count) files will be saved in this folder. Choose your USB stick if you will run them from it."
            panel.canChooseFiles = false
            panel.canChooseDirectories = true
            panel.canCreateDirectories = true
            panel.allowsMultipleSelection = false
            if let last = lastFolder { panel.directoryURL = last }
            panel.beginSheetModal(for: window) { [weak self] response in
                guard response == .OK, let folder = panel.url else { replyHandler("cancel", nil); return }
                do {
                    for f in files {
                        let raw = (f["filename"] as? String) ?? "job.nc"
                        let name = raw.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
                        let data = (f["data"] as? String) ?? ""
                        try data.write(to: folder.appendingPathComponent(name), atomically: true, encoding: .utf8)
                    }
                    self?.lastFolder = folder
                    replyHandler(folder.path, nil)
                } catch {
                    replyHandler(nil, error.localizedDescription)
                }
            }
        case "print":
            let info = NSPrintInfo.shared.copy() as! NSPrintInfo
            info.horizontalPagination = .fit
            info.verticalPagination = .automatic
            info.topMargin = 28; info.bottomMargin = 28; info.leftMargin = 28; info.rightMargin = 28
            let op = webView.printOperation(with: info)
            op.view?.frame = webView.bounds
            op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
            replyHandler("ok", nil)
        case "storeSettings":
            UserDefaults.standard.set(body["data"] as? String, forKey: settingsKey)
            replyHandler("ok", nil)
        default:
            replyHandler(nil, "Unknown action")
        }
    }

    // MARK: <input type="file">
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.title = "Choose a file"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    // MARK: navigation: keep the app on its own page, open web links in the browser
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if url.isFileURL {
            // only the app's own page; a dropped file must not replace it
            decisionHandler(url.lastPathComponent == "index.html" ? .allow : .cancel); return
        }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { decisionHandler(.allow); return }
        if url.scheme == "http" || url.scheme == "https" {
            if navigationAction.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel); return
        }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageReady = true
        openPending()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // alert() and confirm() from the page
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = "CoreCAM"; a.informativeText = message
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = "CoreCAM"; a.informativeText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn) }
    }

    // MARK: menus
    func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About CoreCAM", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide CoreCAM", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = appMenu.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit CoreCAM", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        main.addItem(appItem)

        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: "File")
        fileMenu.addItem(withTitle: "Open DXF…", action: #selector(openDocument(_:)), keyEquivalent: "o")
        fileMenu.addItem(.separator())
        fileMenu.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileItem.submenu = fileMenu
        main.addItem(fileItem)

        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        main.addItem(editItem)

        let viewItem = NSMenuItem()
        let viewMenu = NSMenu(title: "View")
        viewMenu.addItem(withTitle: "Actual Size", action: #selector(actualSize(_:)), keyEquivalent: "0")
        viewMenu.addItem(withTitle: "Zoom In", action: #selector(zoomIn(_:)), keyEquivalent: "+")
        viewMenu.addItem(withTitle: "Zoom Out", action: #selector(zoomOut(_:)), keyEquivalent: "-")
        viewMenu.addItem(.separator())
        let fs = viewMenu.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        viewItem.submenu = viewMenu
        main.addItem(viewItem)

        let windowItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowItem.submenu = windowMenu
        main.addItem(windowItem)
        NSApp.windowsMenu = windowMenu

        let helpItem = NSMenuItem()
        let helpMenu = NSMenu(title: "Help")
        helpMenu.addItem(withTitle: "CoreCAM Guide", action: #selector(openGuide(_:)), keyEquivalent: "?")
        helpItem.submenu = helpMenu
        main.addItem(helpItem)
        NSApp.helpMenu = helpMenu

        NSApp.mainMenu = main
    }

    @objc func openDocument(_ sender: Any?) {
        let panel = NSOpenPanel()
        panel.title = "Choose a DXF drawing"
        panel.allowsMultipleSelection = false
        if let dxf = UTType(filenameExtension: "dxf") { panel.allowedContentTypes = [dxf] }
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self = self, response == .OK, let url = panel.url else { return }
            self.pendingFiles = [url]
            self.openPending()
        }
    }
    @objc func openGuide(_ sender: Any?) {
        if let url = Bundle.main.url(forResource: "CoreCAM Guide", withExtension: "pdf") { NSWorkspace.shared.open(url) }
    }
    @objc func actualSize(_ sender: Any?) { webView.magnification = 1 }
    @objc func zoomIn(_ sender: Any?) { webView.magnification = min(2, webView.magnification + 0.1) }
    @objc func zoomOut(_ sender: Any?) { webView.magnification = max(0.6, webView.magnification - 0.1) }

    func showError(_ text: String) {
        let alert = NSAlert()
        alert.messageText = "CoreCAM"
        alert.informativeText = text
        alert.beginSheetModal(for: window, completionHandler: nil)
    }
}

/// Encodes a Swift string as a JavaScript string literal.
func jsString(_ s: String) -> String {
    if let data = try? JSONEncoder().encode(s), let lit = String(data: data, encoding: .utf8) {
        return lit.replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }
    return "\"\""
}
