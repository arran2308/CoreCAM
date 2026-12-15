// CoreCAM for Windows.
//
// CoreCAM is one HTML page, embedded in this program. The launcher:
//  1. serves the page on http://127.0.0.1 (a fixed address, so settings saved by the page persist);
//  2. opens it in Microsoft Edge (or Google Chrome) as an app window, with no address bar or tabs;
//  3. gives the page two things a browser can't: the settings file IT deploys to
//     C:\ProgramData\CoreCAM\settings.json, and a Windows folder chooser for saving G-code
//     (which, unlike the browser's, can save straight to the root of a USB stick);
//  4. quits a few minutes after the last CoreCAM window closes.
//
// A second launch just opens another window on the running copy.
package main

import (
	"bytes"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed app/index.html
var page []byte

//go:embed app/favicon.ico
var favicon []byte

const (
	firstPort = 47821 // fixed, so the page keeps one origin and its saved settings
	lastPort  = 47825
	idleLimit = 3 * time.Minute
	appTitle  = "CoreCAM"
)

var (
	lastSeen atomic.Int64
	token    string
	saveMu   sync.Mutex
	lastDir  string
	safeName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 _.\-]{0,120}$`)
)

func touch() { lastSeen.Store(time.Now().UnixNano()) }

func main() {
	for p := firstPort; p <= lastPort; p++ {
		if isOurs(p) {
			openWindow(p)
			return
		}
	}
	var ln net.Listener
	var port int
	var err error
	for p := firstPort; p <= lastPort; p++ {
		ln, err = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p))
		if err == nil {
			port = p
			break
		}
	}
	if ln == nil {
		fail("CoreCAM could not start (ports 47821 to 47825 are all in use).\n\n" + err.Error())
		return
	}
	b := make([]byte, 16)
	rand.Read(b)
	token = hex.EncodeToString(b)
	// the page learns the token, so only CoreCAM's own page can ask the launcher to save files
	served := bytes.Replace(page, []byte("<head>"), []byte(`<head><script>window.__ccToken="`+token+`";</script>`), 1)

	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		touch()
		if r.URL.Path != "/" && r.URL.Path != "/index.html" {
			http.NotFound(w, r)
			return
		}
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		w.Write(served)
	})
	mux.HandleFunc("/favicon.ico", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/x-icon")
		w.Write(favicon)
	})
	mux.HandleFunc("/cc-ping", func(w http.ResponseWriter, r *http.Request) {
		touch()
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte("ok"))
	})
	mux.HandleFunc("/cc-alive", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte("corecam2"))
	})
	// settings deployed by IT (Group Policy file copy, Intune, imaging...)
	mux.HandleFunc("/site-settings.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		b, err := os.ReadFile(siteSettingsPath())
		if err != nil || len(b) > 4<<20 || !json.Valid(b) {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(b)
	})
	mux.HandleFunc("/api/save", handleSave)
	srv := &http.Server{Handler: hostOnly(mux), ReadHeaderTimeout: 10 * time.Second}
	touch()
	go srv.Serve(ln)
	if !openWindow(port) {
		return
	}
	for {
		time.Sleep(15 * time.Second)
		saveMu.Lock() // never quit while a save dialog is open
		idle := time.Since(time.Unix(0, lastSeen.Load())) > idleLimit
		saveMu.Unlock()
		if idle {
			return
		}
	}
}

func siteSettingsPath() string {
	if p := os.Getenv("CORECAM_SITE_SETTINGS"); p != "" { // for testing
		return p
	}
	pd := os.Getenv("ProgramData")
	if pd == "" {
		pd = `C:\ProgramData`
	}
	return filepath.Join(pd, "CoreCAM", "settings.json")
}

type saveReq struct {
	Files []struct {
		Filename string `json:"filename"`
		Data     string `json:"data"`
	} `json:"files"`
}

func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}

// POST /api/save {"files":[{"filename","data"}]}: ask where to save, then write the files there.
func handleSave(w http.ResponseWriter, r *http.Request) {
	touch()
	if r.Method != http.MethodPost || r.Header.Get("X-CC-Token") != token {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	var req saveReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<20)).Decode(&req); err != nil || len(req.Files) == 0 || len(req.Files) > 50 {
		reply(w, map[string]any{"error": "bad request"})
		return
	}
	for _, f := range req.Files {
		if !safeName.MatchString(f.Filename) || strings.Contains(f.Filename, "..") {
			reply(w, map[string]any{"error": "bad file name: " + f.Filename})
			return
		}
	}
	saveMu.Lock()
	defer saveMu.Unlock()
	title := fmt.Sprintf("Choose where to save your %d CoreCAM file(s). Choose your USB stick if you will run them from it.", len(req.Files))
	dir, ok, err := pickFolder(title, lastDir)
	touch()
	if err != nil {
		reply(w, map[string]any{"error": err.Error()})
		return
	}
	if !ok {
		reply(w, map[string]any{"cancel": true})
		return
	}
	for _, f := range req.Files {
		if err := os.WriteFile(filepath.Join(dir, f.Filename), []byte(f.Data), 0o644); err != nil {
			reply(w, map[string]any{"error": "could not save " + f.Filename + ": " + err.Error()})
			return
		}
	}
	lastDir = dir
	reply(w, map[string]any{"ok": true, "folder": dir})
}

// Only answer requests addressed to the loopback name, so other web pages cannot use DNS tricks to reach the server.
func hostOnly(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if i := strings.LastIndex(host, ":"); i >= 0 {
			host = host[:i]
		}
		if host != "127.0.0.1" && host != "localhost" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		h.ServeHTTP(w, r)
	})
}

func isOurs(port int) bool {
	c := http.Client{Timeout: 700 * time.Millisecond}
	r, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/cc-alive", port))
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b := make([]byte, 32)
	n, _ := r.Body.Read(b)
	return string(b[:n]) == "corecam2"
}
