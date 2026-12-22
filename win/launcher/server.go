package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

//go:embed app/index.html
var page []byte

//go:embed app/favicon.ico
var favicon []byte

const (
	idleLimit   = 3 * time.Minute // the page calls /cc-ping every 20 seconds while it is open
	maxSettings = 4 << 20
	maxSave     = 64 << 20
	maxFiles    = 50
)

type server struct {
	page  []byte
	token string // given to the page, so no other page can ask for files to be saved

	mu       sync.Mutex
	lastSeen time.Time
	busy     int // folder choosers open
	folder   string
	closing  chan struct{}
	once     sync.Once
	chooser  sync.Mutex // one folder chooser at a time
}

func newServer() *server {
	key := make([]byte, 16)
	if _, err := rand.Read(key); err != nil {
		panic(err)
	}
	s := &server{token: hex.EncodeToString(key), lastSeen: time.Now(), closing: make(chan struct{})}
	s.page = bytes.Replace(page, []byte("<head>"), []byte(`<head><script>window.__ccToken="`+s.token+`"</script>`), 1)
	return s
}

func (s *server) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/", s.servePage)
	mux.HandleFunc("/favicon.ico", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/x-icon")
		w.Write(favicon)
	})
	mux.HandleFunc("/cc-ping", func(w http.ResponseWriter, r *http.Request) { s.seen(); io.WriteString(w, "ok") })
	mux.HandleFunc("/cc-alive", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, identity()) })
	mux.HandleFunc("/cc-close", s.serveClose)
	mux.HandleFunc("/site-settings.json", serveSettings)
	mux.HandleFunc("/api/save", s.serveSave)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Answer only to this computer's own name, so a web site cannot reach the server by renaming itself.
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host != "127.0.0.1" && host != "localhost" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		mux.ServeHTTP(w, r)
	})
}

func (s *server) servePage(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" && r.URL.Path != "/index.html" {
		http.NotFound(w, r)
		return
	}
	s.seen()
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Write(s.page)
}

// serveSettings passes on the settings file that IT has put on this computer, if there is one.
func serveSettings(w http.ResponseWriter, r *http.Request) {
	b, err := os.ReadFile(settingsPath())
	if err != nil || len(b) > maxSettings {
		http.NotFound(w, r)
		return
	}
	b = bytes.TrimPrefix(b, []byte("\xef\xbb\xbf")) // added by some Windows editors
	if !json.Valid(b) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(b)
}

func settingsPath() string {
	if p := os.Getenv("CORECAM_SITE_SETTINGS"); p != "" { // for tests
		return p
	}
	base := os.Getenv("ProgramData")
	if base == "" {
		base = `C:\ProgramData`
	}
	return filepath.Join(base, "CoreCAM", "settings.json")
}

// ---- saving ----

type file struct {
	Name string `json:"filename"`
	Data string `json:"data"`
}

var (
	plainName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 _.\-]{0,120}$`)
	device    = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)`)
)

// serveSave asks for a folder and writes the files there.
func (s *server) serveSave(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-CC-Token")), []byte(s.token)) != 1 {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	answer := func(v map[string]any) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(v)
	}
	var req struct{ Files []file }
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxSave)).Decode(&req); err != nil || len(req.Files) == 0 || len(req.Files) > maxFiles {
		answer(map[string]any{"error": "The files could not be read."})
		return
	}
	for _, f := range req.Files {
		if !plainName.MatchString(f.Name) || strings.Contains(f.Name, "..") || device.MatchString(f.Name) {
			answer(map[string]any{"error": "Windows does not allow the name " + f.Name})
			return
		}
	}
	folder, chosen, err := s.chooseFolder(len(req.Files))
	switch {
	case err != nil:
		answer(map[string]any{"error": err.Error()})
	case !chosen:
		answer(map[string]any{"cancel": true})
	default:
		for _, f := range req.Files {
			if err := os.WriteFile(filepath.Join(folder, f.Name), []byte(f.Data), 0o644); err != nil {
				answer(map[string]any{"error": fmt.Sprintf("%s could not be saved: %v", f.Name, err)})
				return
			}
		}
		answer(map[string]any{"ok": true, "folder": folder})
	}
}

func (s *server) chooseFolder(count int) (string, bool, error) {
	s.chooser.Lock()
	defer s.chooser.Unlock()
	s.mu.Lock()
	s.busy++
	start := s.folder
	s.mu.Unlock()

	what := "file"
	if count > 1 {
		what = fmt.Sprintf("%d files", count)
	}
	folder, chosen, err := pickFolder("Choose where to save your "+what+". Choose the USB stick if you will run from it.", start)

	s.mu.Lock()
	s.busy--
	s.lastSeen = time.Now()
	if err == nil && chosen {
		s.folder = folder
	}
	s.mu.Unlock()
	return folder, chosen, err
}

// ---- running and closing ----

func (s *server) seen() {
	s.mu.Lock()
	s.lastSeen = time.Now()
	s.mu.Unlock()
}

// serveClose lets a newer or older copy of CoreCAM take over. The header keeps web pages out.
func (s *server) serveClose(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || r.Header.Get("X-CC-Close") == "" {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	s.mu.Lock()
	inUse := s.busy > 0 || time.Since(s.lastSeen) < 75*time.Second // a window is still open (browsers slow a hidden window to one call a minute)
	s.mu.Unlock()
	if inUse {
		http.Error(w, "in use", http.StatusConflict)
		return
	}
	io.WriteString(w, "closing")
	s.once.Do(func() { close(s.closing) })
}

func (s *server) waitUntilIdle() {
	tick := time.NewTicker(15 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-s.closing:
			time.Sleep(200 * time.Millisecond) // let the reply go out
			return
		case <-tick.C:
			s.mu.Lock()
			idle := s.busy == 0 && time.Since(s.lastSeen) > idleLimit
			s.mu.Unlock()
			if idle {
				return
			}
		}
	}
}

func identity() string { return "corecam " + version }

var local = http.Client{Timeout: 700 * time.Millisecond}

// whoIsAt returns the identity of the CoreCAM serving a port, or "" if there is none.
func whoIsAt(port int) string {
	r, err := local.Get(fmt.Sprintf("http://127.0.0.1:%d/cc-alive", port))
	if err != nil {
		return ""
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 40))
	if strings.HasPrefix(string(b), "corecam") {
		return string(b)
	}
	return ""
}

func askToClose(port int) bool {
	req, _ := http.NewRequest(http.MethodPost, fmt.Sprintf("http://127.0.0.1:%d/cc-close", port), nil)
	req.Header.Set("X-CC-Close", "1")
	r, err := local.Do(req)
	if err != nil {
		return false
	}
	r.Body.Close()
	if r.StatusCode != http.StatusOK {
		return false
	}
	for i := 0; i < 20; i++ {
		time.Sleep(100 * time.Millisecond)
		if whoIsAt(port) == "" {
			return true
		}
	}
	return false
}
