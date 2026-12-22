// The menu bar.
import Cocoa

@MainActor
func makeMenu(for app: App) -> NSMenu {
    func item(_ title: String, _ action: Selector, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command, to target: AnyObject? = nil) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.keyEquivalentModifierMask = modifiers
        i.target = target
        return i
    }
    func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
        let m = NSMenu(title: title)
        items.forEach(m.addItem)
        let holder = NSMenuItem()
        holder.submenu = m
        return holder
    }
    let bar = NSMenu()
    bar.addItem(menu("CoreCAM", [
        item("About CoreCAM", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
        .separator(),
        item("Hide CoreCAM", #selector(NSApplication.hide(_:)), "h"),
        item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
        .separator(),
        item("Quit CoreCAM", #selector(NSApplication.terminate(_:)), "q")
    ]))
    bar.addItem(menu("File", [
        item("Open DXF…", #selector(App.chooseDrawing(_:)), "o", to: app),
        .separator(),
        item("Close Window", #selector(NSWindow.performClose(_:)), "w")
    ]))
    bar.addItem(menu("Edit", [
        item("Undo", Selector(("undo:")), "z"),
        item("Redo", Selector(("redo:")), "z", [.command, .shift]),
        .separator(),
        item("Cut", #selector(NSText.cut(_:)), "x"),
        item("Copy", #selector(NSText.copy(_:)), "c"),
        item("Paste", #selector(NSText.paste(_:)), "v"),
        item("Select All", #selector(NSText.selectAll(_:)), "a")
    ]))
    bar.addItem(menu("View", [
        item("Actual Size", #selector(App.actualSize(_:)), "0", to: app),
        item("Zoom In", #selector(App.zoomIn(_:)), "+", to: app),
        item("Zoom Out", #selector(App.zoomOut(_:)), "-", to: app),
        .separator(),
        item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])
    ]))
    let windows = menu("Window", [
        item("Minimise", #selector(NSWindow.performMiniaturize(_:)), "m"),
        item("Zoom", #selector(NSWindow.performZoom(_:)))
    ])
    bar.addItem(windows)
    let help = menu("Help", [item("CoreCAM Guide", #selector(App.openGuide(_:)), "?", to: app)])
    bar.addItem(help)
    NSApp.windowsMenu = windows.submenu
    NSApp.helpMenu = help.submenu
    return bar
}
