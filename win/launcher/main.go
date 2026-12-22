// CoreCAM for Windows.
//
// CoreCAM is a single web page. This program carries that page inside it, serves it to this
// computer only, and opens it in a Microsoft Edge window that looks like any other application.
// It also does two jobs a web page cannot: reading the settings file deployed by IT, and saving
// G-code straight to a USB stick. It closes a few minutes after its last window.
package main

import (
	"fmt"
	"net"
	"net/http"
	"time"
)

// version is set by the release script and must match the page.
var version = "dev"

// The page keeps its settings under the address it is served from, so the address must not change
// between runs. The spare ports are for the rare computer where the first one is taken.
const (
	firstPort = 47821
	lastPort  = 47825
)

func main() {
	for port := firstPort; port <= lastPort; port++ {
		switch other := whoIsAt(port); other {
		case "":
			continue
		case identity():
			openWindow(port) // already running: just show another window
			return
		default:
			// A different version is still open. Newer ones close when asked. 2.x closes itself in a few minutes.
			if !askToClose(port) {
				fail("Another version of CoreCAM is still running.\n\nClose its windows, wait three minutes and open CoreCAM again.")
				return
			}
		}
	}

	listener, port := listen()
	if listener == nil {
		fail(fmt.Sprintf("CoreCAM could not start. Ports %d to %d are all in use on this computer.", firstPort, lastPort))
		return
	}
	s := newServer()
	go (&http.Server{Handler: s.handler(), ReadHeaderTimeout: 10 * time.Second}).Serve(listener)
	if openWindow(port) {
		s.waitUntilIdle()
	}
}

func listen() (net.Listener, int) {
	for port := firstPort; port <= lastPort; port++ {
		if l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port)); err == nil {
			return l, port
		}
	}
	return nil, 0
}
