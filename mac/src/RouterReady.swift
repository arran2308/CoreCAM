// Router Ready for macOS
// A native window around the Router Ready web app, with native Save, Open and clipboard.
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
    let settingsKey = "routerReady.settings"

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()

        let content = WKUserContentController()
        let saved = UserDefaults.standard.string(forKey: settingsKey)
        let bootstrap = "window.__rrNative = { settings: \(saved.map { jsString($0) } ?? "null") };"
        content.addUserScript(WKUserScript(source: bootstrap, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.addScriptMessageHandler(self, contentWorld: .page, name: "rr")

        let config = WKWebViewConfiguration()
        config.userContentController = content
        config.websiteDataStore = .default()

        webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.allowsMagnification = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Router Ready"
        window.minSize = NSSize(width: 960, height: 620)
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("RouterReadyMainWindow")
        window.makeKeyAndOrderFront(nil)

        if let url = Bundle.main.url(forResource: "index", withExtension: "html") {
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // Files dropped on the Dock icon or opened with "Open With"
    func application(_ application: NSApplication, open urls: [URL]) {
        pendingFiles.append(contentsOf: urls)
        if pageReady { openPending() }
    }

    func openPending() {
        guard let url = pendingFiles.first else { return }
        pendingFiles.removeAll()
        var contents = try? String(contentsOf: url, encoding: .utf8)
        if contents == nil { contents = try? String(contentsOf: url, encoding: .isoLatin1) }
        guard let text = contents else {
            showError("Could not read \(url.lastPathComponent).")
            return
        }
        let js = "window.__rrOpen && window.__rrOpen(\(jsString(text)), \(jsString(url.lastPathComponent)));"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: JavaScript bridge: window.webkit.messageHandlers.rr.postMessage({...}) returns a Promise
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "Bad message"); return
        }
        switch action {
        case "save":
            let name = (body["filename"] as? String) ?? "job.nc"
            let data = (body["data"] as? String) ?? ""
            let panel = NSSavePanel()
            panel.title = "Save G-code"
            panel.nameFieldStringValue = name
            panel.canCreateDirectories = true
            panel.isExtensionHidden = false
            panel.beginSheetModal(for: window) { response in
                guard response == .OK, let url = panel.url else { replyHandler("cancelled", nil); return }
                do {
                    try data.write(to: url, atomically: true, encoding: .utf8)
                    replyHandler("saved", nil)
                } catch {
                    replyHandler(nil, error.localizedDescription)
                }
            }
        case "saveMany":
            let files = (body["files"] as? [[String: Any]]) ?? []
            let panel = NSOpenPanel()
            panel.title = "Choose a folder for the G-code files"
            panel.prompt = "Save Here"
            panel.message = "\(files.count) G-code files will be saved in this folder."
            panel.canChooseFiles = false
            panel.canChooseDirectories = true
            panel.canCreateDirectories = true
            panel.allowsMultipleSelection = false
            panel.beginSheetModal(for: window) { response in
                guard response == .OK, let folder = panel.url else { replyHandler("cancelled", nil); return }
                do {
                    for f in files {
                        let name = ((f["filename"] as? String) ?? "job.nc").replacingOccurrences(of: "/", with: "-")
                        let data = (f["data"] as? String) ?? ""
                        try data.write(to: folder.appendingPathComponent(name), atomically: true, encoding: .utf8)
                    }
                    replyHandler("saved", nil)
                    NSWorkspace.shared.activateFileViewerSelecting([folder.appendingPathComponent(((files.first?["filename"] as? String) ?? ""))])
                } catch {
                    replyHandler(nil, error.localizedDescription)
                }
            }
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString((body["data"] as? String) ?? "", forType: .string)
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
        panel.title = "Choose a DXF drawing"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        if let dxf = UTType(filenameExtension: "dxf") { panel.allowedContentTypes = [dxf] }
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    // MARK: navigation: keep the app on its own page, open web links in the browser
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if url.isFileURL || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
            if navigationAction.navigationType == .linkActivated && url.isFileURL && url.pathExtension.lowercased() != "html" {
                decisionHandler(.cancel); return
            }
            decisionHandler(.allow); return
        }
        if url.scheme == "http" || url.scheme == "https" {
            if navigationAction.targetFrame?.isMainFrame ?? true, navigationAction.navigationType == .linkActivated {
                NSWorkspace.shared.open(url)
                decisionHandler(.cancel); return
            }
            decisionHandler(.allow); return // fonts and other sub-resources
        }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageReady = true
        openPending()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    // MARK: menus
    func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Router Ready", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Router Ready", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = appMenu.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Router Ready", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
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
        viewMenu.addItem(withTitle: "Reload", action: #selector(reloadPage(_:)), keyEquivalent: "r")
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
    @objc func reloadPage(_ sender: Any?) { webView.reload() }
    @objc func actualSize(_ sender: Any?) { webView.magnification = 1 }
    @objc func zoomIn(_ sender: Any?) { webView.magnification = min(2, webView.magnification + 0.1) }
    @objc func zoomOut(_ sender: Any?) { webView.magnification = max(0.6, webView.magnification - 0.1) }

    func showError(_ text: String) {
        let alert = NSAlert()
        alert.messageText = "Router Ready"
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
