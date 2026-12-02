// Router Ready for Windows.
//
// The app itself is one HTML page (embedded in this program). Windows has no built-in way to give a
// web page a serial port except a Chromium browser, so this launcher:
//  1. serves the page on http://127.0.0.1 (a secure origin, so Web Serial, the Save dialog and
//     saved settings all work, and settings persist because the address never changes);
//  2. opens it in Microsoft Edge (or Google Chrome) as an app window, with no address bar or tabs;
//  3. stays in the background while a window is open and quits a few minutes after the last one closes.
//
// A second launch just opens another window on the running copy.
package main

import (
	_ "embed"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed app/index.html
var page []byte

//go:embed app/favicon.ico
var favicon []byte

const (
	firstPort = 47811 // fixed, so the page keeps one origin and its saved settings
	lastPort  = 47815
	idleLimit = 3 * time.Minute
	appTitle  = "Router Ready"
)

var lastSeen atomic.Int64

func touch() { lastSeen.Store(time.Now().UnixNano()) }

func main() {
	// Already running? Just open another window on it.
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
		fail("Router Ready could not start its local page server (ports 47811 to 47815 are all in use).\n\n" + err.Error())
		return
	}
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
		w.Write(page)
	})
	mux.HandleFunc("/favicon.ico", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/x-icon")
		w.Write(favicon)
	})
	mux.HandleFunc("/rr-ping", func(w http.ResponseWriter, r *http.Request) {
		touch()
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte("ok"))
	})
	mux.HandleFunc("/rr-alive", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte("router-ready"))
	})
	srv := &http.Server{Handler: hostOnly(mux), ReadHeaderTimeout: 10 * time.Second}
	touch()
	go srv.Serve(ln)
	if !openWindow(port) {
		return
	}
	// Quit once no window has checked in for a while (the page pings every 20 s).
	for {
		time.Sleep(15 * time.Second)
		if time.Since(time.Unix(0, lastSeen.Load())) > idleLimit {
			return
		}
	}
}

// Only answer requests addressed to this machine's loopback name, so other web pages cannot use
// DNS tricks to read the server.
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
	r, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/rr-alive", port))
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b := make([]byte, 32)
	n, _ := r.Body.Read(b)
	return string(b[:n]) == "router-ready"
}
