// CoreCAM for macOS: a window around the CoreCAM page.
// The page does the work. The app gives it a folder chooser, printing, a menu bar and settings that last.
import Cocoa
import UniformTypeIdentifiers
import WebKit

@main
@MainActor
final class App: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var bridge: Bridge!
    private var pageIsReady = false
    private var waiting: URL?   // a drawing opened before the page was ready

    static func main() {
        let app = NSApplication.shared
        let delegate = App()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = makeMenu(for: self)
        bridge = Bridge()

        let content = WKUserContentController()
        content.addUserScript(WKUserScript(source: bridge.startScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.addScriptMessageHandler(bridge, contentWorld: .page, name: "cc")
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = content
        web = WKWebView(frame: .zero, configuration: configuration)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.allowsMagnification = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1400, height: 880),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "CoreCAM"
        window.minSize = NSSize(width: 900, height: 600)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("CoreCAMMainWindow")
        window.makeKeyAndOrderFront(nil)
        bridge.window = window
        bridge.web = web

        if let page = Bundle.main.url(forResource: "index", withExtension: "html") {
            web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        } else {
            tell("CoreCAM is incomplete. Install it again.")
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // MARK: Drawings, from File > Open, the Dock icon or Open With

    func application(_ application: NSApplication, open urls: [URL]) {
        if let url = urls.first { openDrawing(url) }
    }

    @objc func chooseDrawing(_ sender: Any?) {
        let panel = NSOpenPanel()
        panel.message = "Choose a DXF drawing"
        if let dxf = UTType(filenameExtension: "dxf") { panel.allowedContentTypes = [dxf] }
        panel.beginSheetModal(for: window) { [weak self] answer in
            if answer == .OK, let url = panel.url { self?.openDrawing(url) }
        }
    }

    private func openDrawing(_ url: URL) {
        guard pageIsReady else { waiting = url; return }
        guard let data = try? Data(contentsOf: url),
              let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else {
            tell("\(url.lastPathComponent) could not be read.")
            return
        }
        web.evaluateJavaScript("window.__ccOpen(\(javaScript(text)), \(javaScript(url.lastPathComponent)))", completionHandler: nil)
    }

    // MARK: Other menu commands

    @objc func openGuide(_ sender: Any?) {
        if let guide = Bundle.main.url(forResource: "CoreCAM Guide", withExtension: "pdf") { NSWorkspace.shared.open(guide) }
    }
    @objc func actualSize(_ sender: Any?) { web.magnification = 1 }
    @objc func zoomIn(_ sender: Any?) { web.magnification = min(2, web.magnification + 0.1) }
    @objc func zoomOut(_ sender: Any?) { web.magnification = max(1, web.magnification - 0.1) }

    private func tell(_ message: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window, completionHandler: nil)
    }
}

// MARK: - The page

extension App: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageIsReady = true
        if let url = waiting { waiting = nil; openDrawing(url) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pageIsReady = false
        webView.reload()
    }

    // Only CoreCAM's own page opens here, so a file dropped on the window cannot replace it.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        switch url.scheme {
        case "file": decisionHandler(url.lastPathComponent == "index.html" ? .allow : .cancel)
        case "about", "blob", "data": decisionHandler(.allow)
        default:
            if action.navigationType == .linkActivated, url.scheme == "https" { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        }
    }

    // <input type="file">
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
}

/// A Swift string written as JavaScript.
func javaScript(_ text: String) -> String {
    guard let data = try? JSONEncoder().encode(text), let quoted = String(data: data, encoding: .utf8) else { return "\"\"" }
    return quoted.replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029")
}
