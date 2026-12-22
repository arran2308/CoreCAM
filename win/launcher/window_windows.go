package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
)

func wide(s string) *uint16 {
	p, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		p, _ = syscall.UTF16PtrFromString("")
	}
	return p
}

func fail(message string) {
	const iconError = 0x10
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(message))), uintptr(unsafe.Pointer(wide("CoreCAM"))), iconError)
}

// ---- the browser window ----

func openWindow(port int) bool {
	browser := findBrowser()
	if browser == "" {
		fail("CoreCAM needs Microsoft Edge or Google Chrome, and neither is on this computer.\n\nAsk IT to install Microsoft Edge.")
		return false
	}
	cmd := exec.Command(browser, fmt.Sprintf("--app=http://127.0.0.1:%d/?ccwin=1", port), "--no-first-run", "--no-default-browser-check")
	if err := cmd.Start(); err != nil {
		fail("CoreCAM could not open its window.\n\n" + err.Error())
		return false
	}
	go cmd.Wait()
	return true
}

// findBrowser prefers Edge, which every supported version of Windows includes.
func findBrowser() string {
	for _, b := range []struct{ exe, usual string }{
		{"msedge.exe", `Microsoft\Edge\Application\msedge.exe`},
		{"chrome.exe", `Google\Chrome\Application\chrome.exe`},
	} {
		var places []string
		for _, root := range []syscall.Handle{syscall.HKEY_LOCAL_MACHINE, syscall.HKEY_CURRENT_USER} {
			places = append(places, registryValue(root, `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\`+b.exe))
		}
		for _, folder := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if v := os.Getenv(folder); v != "" {
				places = append(places, filepath.Join(v, b.usual))
			}
		}
		for _, p := range places {
			if st, err := os.Stat(p); p != "" && err == nil && !st.IsDir() {
				return p
			}
		}
	}
	return ""
}

// registryValue reads a key's default value.
func registryValue(root syscall.Handle, path string) string {
	var key syscall.Handle
	if syscall.RegOpenKeyEx(root, wide(path), 0, syscall.KEY_READ, &key) != nil {
		return ""
	}
	defer syscall.RegCloseKey(key)
	var kind, size uint32
	if syscall.RegQueryValueEx(key, nil, nil, &kind, nil, &size) != nil || size == 0 {
		return ""
	}
	buf := make([]uint16, size/2+1)
	size = uint32(len(buf) * 2)
	if syscall.RegQueryValueEx(key, nil, nil, &kind, (*byte)(unsafe.Pointer(&buf[0])), &size) != nil {
		return ""
	}
	return strings.Trim(expand(syscall.UTF16ToString(buf)), `"`)
}

// expand replaces %NAME% with that environment variable.
func expand(s string) string {
	parts := strings.Split(s, "%")
	if len(parts)%2 == 0 { // an odd percent sign: leave it alone
		return s
	}
	for i := 1; i < len(parts); i += 2 {
		parts[i] = os.Getenv(parts[i])
	}
	return strings.Join(parts, "")
}

// ---- the folder chooser ----
// The classic Windows chooser is used because it accepts the root of a USB stick.

type browseInfo struct {
	owner       uintptr
	root        uintptr
	displayName *uint16
	title       *uint16
	flags       uint32
	callback    uintptr
	param       uintptr // passed to the callback: the folder to start in
	image       int32
}

func pickFolder(title, start string) (folder string, chosen bool, err error) {
	done := make(chan struct{})
	go func() { // the chooser needs a thread of its own
		defer close(done)
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		const apartmentThreaded = 2
		ole32.NewProc("CoInitializeEx").Call(0, apartmentThreaded)
		defer ole32.NewProc("CoUninitialize").Call()

		const onlyFolders, editBox, newStyle = 0x1, 0x10, 0x40
		name := make([]uint16, 260)
		startFolder = nil
		if start != "" {
			startFolder = wide(start)
		}
		info := browseInfo{displayName: &name[0], title: wide(title), flags: onlyFolders | editBox | newStyle, callback: chooserCallback}
		item, _, _ := shell32.NewProc("SHBrowseForFolderW").Call(uintptr(unsafe.Pointer(&info)))
		if item == 0 {
			return
		}
		defer ole32.NewProc("CoTaskMemFree").Call(item)
		path := make([]uint16, 1024)
		if ok, _, _ := shell32.NewProc("SHGetPathFromIDListW").Call(item, uintptr(unsafe.Pointer(&path[0]))); ok == 0 {
			err = errors.New("Files can't be saved there. Choose a folder or a drive.")
			return
		}
		folder, chosen = syscall.UTF16ToString(path), true
	}()
	<-done
	return
}

var (
	startFolder     *uint16
	chooserCallback = syscall.NewCallback(onChooser)
)

// onChooser brings the chooser in front of the CoreCAM window and opens it at the last folder used.
func onChooser(window, message, _, _ uintptr) uintptr {
	const initialised, setSelection = 1, 0x467
	if message != initialised {
		return 0
	}
	const noSize, noMove = 0x1, 0x2
	topmost := ^uintptr(0)
	user32.NewProc("SetWindowPos").Call(window, topmost, 0, 0, 0, 0, noSize|noMove)
	front, _, _ := user32.NewProc("GetForegroundWindow").Call()
	theirs, _, _ := user32.NewProc("GetWindowThreadProcessId").Call(front, 0)
	ours, _, _ := kernel32.NewProc("GetCurrentThreadId").Call()
	attach := user32.NewProc("AttachThreadInput")
	shared := theirs != 0 && theirs != ours
	if shared { // Windows only lets the front window's thread hand over the focus
		attach.Call(ours, theirs, 1)
	}
	user32.NewProc("SetForegroundWindow").Call(window)
	user32.NewProc("BringWindowToTop").Call(window)
	if shared {
		attach.Call(ours, theirs, 0)
	}
	if startFolder != nil {
		user32.NewProc("SendMessageW").Call(window, setSelection, 1, uintptr(unsafe.Pointer(startFolder)))
	}
	return 0
}
