// What the page can ask the app to do, through window.webkit.messageHandlers.cc.
import Cocoa
import WebKit

@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var window: NSWindow?
    weak var web: WKWebView?
    private var lastFolder: URL?
    private let key = "corecam.settings.v2"   // the same key in every version, so an update keeps the settings
    private let deployed = "/Library/Application Support/CoreCAM/settings.json"

    /// Runs before the page: hands over the saved settings and any that IT has put on this Mac.
    var startScript: String {
        let saved = UserDefaults.standard.string(forKey: key).map(javaScript) ?? "null"
        let site = (try? String(contentsOfFile: deployed, encoding: .utf8)).map(javaScript) ?? "null"
        return "window.__ccNative = { settings: \(saved) }; window.__ccSite = \(site);"
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let request = message.body as? [String: Any] ?? [:]
        switch request["action"] as? String {
        case "saveMany":
            let files = (request["files"] as? [[String: String]] ?? []).compactMap { f in f["filename"].map { ($0, f["data"] ?? "") } }
            save(files, then: replyHandler)
        case "storeSettings":
            UserDefaults.standard.set(request["data"] as? String, forKey: key)
            replyHandler("ok", nil)
        case "print":
            printPage()
            replyHandler("ok", nil)
        default:
            replyHandler(nil, "CoreCAM does not know how to do that.")
        }
    }

    /// Asks for a folder and puts the files in it. Replies with the folder, or "cancel".
    private func save(_ files: [(name: String, data: String)], then reply: @escaping (Any?, String?) -> Void) {
        guard let window, !files.isEmpty else { reply(nil, "There is nothing to save."); return }
        let panel = NSOpenPanel()
        panel.message = "Choose where to save \(files.count == 1 ? "your file" : "your \(files.count) files"). Choose the USB stick if you will run from it."
        panel.prompt = "Save Here"
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.canCreateDirectories = true
        panel.directoryURL = lastFolder
        panel.beginSheetModal(for: window) { [weak self] answer in
            guard answer == .OK, let folder = panel.url else { reply("cancel", nil); return }
            do {
                for file in files {
                    let name = file.name.components(separatedBy: CharacterSet(charactersIn: "/:")).joined(separator: "-")
                    try file.data.write(to: folder.appendingPathComponent(name), atomically: true, encoding: .utf8)
                }
                self?.lastFolder = folder
                reply(folder.path, nil)
            } catch {
                reply(nil, error.localizedDescription)
            }
        }
    }

    private func printPage() {
        guard let web, let window else { return }
        let info = NSPrintInfo.shared.copy() as? NSPrintInfo ?? NSPrintInfo()
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        (info.topMargin, info.bottomMargin, info.leftMargin, info.rightMargin) = (28, 28, 28, 28)
        let job = web.printOperation(with: info)
        job.view?.frame = web.bounds
        job.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }
}
