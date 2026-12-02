// Command artifacts runs the artifact service: "artifacts http" or "artifacts mcp".
package main

import (
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"time"

	"artifacts/internal/core"
	"artifacts/internal/fsstore"
	"artifacts/internal/httpapi"
	"artifacts/internal/mcp"
)

func main() {
	log.SetOutput(os.Stderr)
	if err := run(os.Args[1:]); err != nil {
		log.Fatal(err)
	}
}

func run(args []string) error {
	if len(args) != 1 || (args[0] != "http" && args[0] != "mcp") {
		return errors.New("usage: artifacts http|mcp")
	}
	dir := os.Getenv("DATA_DIR")
	if dir == "" {
		return errors.New("DATA_DIR is required")
	}
	port := os.Getenv("PORT")
	if args[0] == "http" && port == "" {
		return errors.New("PORT is required")
	}
	store, err := fsstore.Open(dir)
	if err != nil {
		return fmt.Errorf("open DATA_DIR: %w", err)
	}
	svc := core.New(store, store.CursorKey())
	if args[0] == "mcp" {
		return mcp.Serve(svc, os.Stdin, os.Stdout)
	}
	l, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", port))
	if err != nil {
		return err
	}
	server := &http.Server{
		Handler:                      httpapi.New(svc),
		ReadHeaderTimeout:            10 * time.Second,
		ReadTimeout:                  60 * time.Second,
		IdleTimeout:                  2 * time.Minute,
		DisableGeneralOptionsHandler: true,
	}
	log.Printf("listening on http://%s", l.Addr())
	return server.Serve(l)
}
