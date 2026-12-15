//go:build !windows

package main

import (
	"errors"
	"fmt"
	"os"
)

// Development and test builds on other systems: print the address, save into $CORECAM_TEST_SAVE_DIR.
func openWindow(port int) bool { fmt.Printf("open http://127.0.0.1:%d/?ccwin=1\n", port); return true }
func fail(msg string)          { fmt.Println("ERROR:", msg) }
func pickFolder(title, start string) (string, bool, error) {
	d := os.Getenv("CORECAM_TEST_SAVE_DIR")
	if d == "" {
		return "", false, errors.New("no folder chooser on this system")
	}
	if d == "cancel" {
		return "", false, nil
	}
	return d, true, nil
}
