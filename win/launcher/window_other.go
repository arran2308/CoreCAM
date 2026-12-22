//go:build !windows

package main

import (
	"errors"
	"fmt"
	"os"
)

// Stand-ins so the server can be tested on other systems.

func openWindow(port int) bool { fmt.Printf("open http://127.0.0.1:%d/?ccwin=1\n", port); return true }
func fail(message string)      { fmt.Println("ERROR:", message) }

func pickFolder(_, _ string) (string, bool, error) {
	switch d := os.Getenv("CORECAM_TEST_SAVE_DIR"); d {
	case "":
		return "", false, errors.New("no folder chooser on this system")
	case "cancel":
		return "", false, nil
	default:
		return d, true, nil
	}
}
