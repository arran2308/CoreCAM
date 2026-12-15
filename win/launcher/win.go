//go:build windows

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

func openWindow(port int) bool {
	url := fmt.Sprintf("http://127.0.0.1:%d/?ccwin=1", port)
	browser := findBrowser()
	if browser == "" {
		fail("CoreCAM needs Microsoft Edge or Google Chrome, and neither was found on this computer.\n\nAsk IT to install Microsoft Edge.")
		return false
	}
	cmd := exec.Command(browser, "--app="+url, "--no-first-run", "--no-default-browser-check")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if err := cmd.Start(); err != nil {
		fail("CoreCAM could not open Microsoft Edge.\n\n" + err.Error())
		return false
	}
	go cmd.Wait()
	return true
}

// Edge first (every supported Windows has it), then Chrome. App Paths is where installers register them.
func findBrowser() string {
	for _, exe := range []string{"msedge.exe", "chrome.exe"} {
		for _, root := range []syscall.Handle{syscall.HKEY_LOCAL_MACHINE, syscall.HKEY_CURRENT_USER} {
			if p := regDefault(root, `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\`+exe); p != "" && exists(p) {
				return p
			}
		}
		var dirs []string
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if v := os.Getenv(env); v != "" {
				dirs = append(dirs, v)
			}
		}
		sub := map[string]string{"msedge.exe": `Microsoft\Edge\Application\msedge.exe`, "chrome.exe": `Google\Chrome\Application\chrome.exe`}[exe]
		for _, d := range dirs {
			if p := filepath.Join(d, sub); exists(p) {
				return p
			}
		}
	}
	return ""
}

func exists(p string) bool { st, err := os.Stat(p); return err == nil && !st.IsDir() }

func regDefault(root syscall.Handle, path string) string {
	var k syscall.Handle
	p, _ := syscall.UTF16PtrFromString(path)
	if syscall.RegOpenKeyEx(root, p, 0, syscall.KEY_READ, &k) != nil {
		return ""
	}
	defer syscall.RegCloseKey(k)
	var typ, n uint32
	if syscall.RegQueryValueEx(k, nil, nil, &typ, nil, &n) != nil || n == 0 {
		return ""
	}
	buf := make([]uint16, n/2+1)
	if syscall.RegQueryValueEx(k, nil, nil, &typ, (*byte)(unsafe.Pointer(&buf[0])), &n) != nil {
		return ""
	}
	s := syscall.UTF16ToString(buf)
	if typ == syscall.REG_EXPAND_SZ {
		s = expandPercent(s)
	}
	return strings.Trim(s, `"`)
}

func fail(msg string) {
	box := user32.NewProc("MessageBoxW")
	t, _ := syscall.UTF16PtrFromString(appTitle)
	m, _ := syscall.UTF16PtrFromString(msg)
	box.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10) // MB_ICONERROR
}

// expandPercent replaces %NAME% with the environment variable's value.
func expandPercent(s string) string {
	var b strings.Builder
	for {
		i := strings.Index(s, "%")
		if i < 0 {
			break
		}
		j := strings.Index(s[i+1:], "%")
		if j < 0 {
			break
		}
		b.WriteString(s[:i])
		b.WriteString(os.Getenv(s[i+1 : i+1+j]))
		s = s[i+2+j:]
	}
	b.WriteString(s)
	return b.String()
}

// ---- Windows folder chooser (SHBrowseForFolder), shown on top of the CoreCAM window ----

var (
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	pSHBrowseForFolder   = shell32.NewProc("SHBrowseForFolderW")
	pSHGetPathFromIDList = shell32.NewProc("SHGetPathFromIDListW")
	pCoInitializeEx      = ole32.NewProc("CoInitializeEx")
	pCoUninitialize      = ole32.NewProc("CoUninitialize")
	pCoTaskMemFree       = ole32.NewProc("CoTaskMemFree")
	pSetWindowPos        = user32.NewProc("SetWindowPos")
	pSetForegroundWindow = user32.NewProc("SetForegroundWindow")
	pGetForegroundWindow = user32.NewProc("GetForegroundWindow")
	pGetWindowThreadPID  = user32.NewProc("GetWindowThreadProcessId")
	pAttachThreadInput   = user32.NewProc("AttachThreadInput")
	pBringWindowToTop    = user32.NewProc("BringWindowToTop")
	pSendMessage         = user32.NewProc("SendMessageW")
	pGetCurrentThreadId  = kernel32.NewProc("GetCurrentThreadId")
	browseStart          *uint16
	browseCallback       = syscall.NewCallback(browseProc)
)

type browseInfo struct {
	hwndOwner      uintptr
	pidlRoot       uintptr
	pszDisplayName *uint16
	lpszTitle      *uint16
	ulFlags        uint32
	lpfn           uintptr
	lParam         uintptr
	iImage         int32
}

func browseProc(hwnd, msg, lp, data uintptr) uintptr {
	if msg == 1 { // BFFM_INITIALIZED: bring the dialog to the front and open it at the last folder used
		pSetWindowPos.Call(hwnd, ^uintptr(0), 0, 0, 0, 0, 0x0001|0x0002) // HWND_TOPMOST, SWP_NOSIZE|SWP_NOMOVE
		fg, _, _ := pGetForegroundWindow.Call()
		ft, _, _ := pGetWindowThreadPID.Call(fg, 0)
		me, _, _ := pGetCurrentThreadId.Call()
		if ft != 0 && ft != me {
			pAttachThreadInput.Call(me, ft, 1)
			pSetForegroundWindow.Call(hwnd)
			pBringWindowToTop.Call(hwnd)
			pAttachThreadInput.Call(me, ft, 0)
		} else {
			pSetForegroundWindow.Call(hwnd)
		}
		if browseStart != nil {
			pSendMessage.Call(hwnd, 0x467, 1, uintptr(unsafe.Pointer(browseStart))) // BFFM_SETSELECTIONW
		}
	}
	return 0
}

func pickFolder(title, start string) (string, bool, error) {
	type result struct {
		dir string
		ok  bool
		err error
	}
	ch := make(chan result, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		pCoInitializeEx.Call(0, 2) // COINIT_APARTMENTTHREADED
		defer pCoUninitialize.Call()
		t, _ := syscall.UTF16PtrFromString(title)
		browseStart = nil
		if start != "" {
			browseStart, _ = syscall.UTF16PtrFromString(start)
		}
		name := make([]uint16, 260)
		bi := browseInfo{pszDisplayName: &name[0], lpszTitle: t, ulFlags: 0x0001 | 0x0040 | 0x0010, lpfn: browseCallback} // RETURNONLYFSDIRS|NEWDIALOGSTYLE|EDITBOX
		pidl, _, _ := pSHBrowseForFolder.Call(uintptr(unsafe.Pointer(&bi)))
		if pidl == 0 {
			ch <- result{}
			return
		}
		defer pCoTaskMemFree.Call(pidl)
		buf := make([]uint16, 1024)
		if r, _, _ := pSHGetPathFromIDList.Call(pidl, uintptr(unsafe.Pointer(&buf[0]))); r == 0 {
			ch <- result{err: errors.New("that place can't hold files; choose a folder or drive")}
			return
		}
		ch <- result{dir: syscall.UTF16ToString(buf), ok: true}
	}()
	r := <-ch
	return r.dir, r.ok, r.err
}
