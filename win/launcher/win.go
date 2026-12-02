//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

func openWindow(port int) bool {
	url := fmt.Sprintf("http://127.0.0.1:%d/?rrwin=1", port)
	browser := findBrowser()
	if browser == "" {
		fail("Router Ready needs Microsoft Edge or Google Chrome, and neither was found on this computer.\n\nAsk IT to install Microsoft Edge.")
		return false
	}
	cmd := exec.Command(browser, "--app="+url, "--no-first-run", "--no-default-browser-check")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if err := cmd.Start(); err != nil {
		fail("Router Ready could not open Microsoft Edge.\n\n" + err.Error())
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
	user32 := syscall.NewLazyDLL("user32.dll")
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
