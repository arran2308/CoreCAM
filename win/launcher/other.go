//go:build !windows

package main

import "fmt"

// Used only to test the page server on Linux or macOS.
func openWindow(port int) bool { fmt.Printf("open http://127.0.0.1:%d/?rrwin=1\n", port); return true }
func fail(msg string)          { fmt.Println("ERROR:", msg) }
