// Command artifacts runs the artifact service as "http" or "mcp".
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"artifacts/internal/core"
	"artifacts/internal/fsstore"
	"artifacts/internal/httpapi"
	"artifacts/internal/mcp"
)

func main() {
	log.SetOutput(os.Stderr) // stdout belongs to the MCP protocol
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
	store, err := fsstore.Open(dir)
	if err != nil {
		return fmt.Errorf("open data directory: %w", err)
	}
	svc := core.New(store, store.CursorKey())
	if args[0] == "mcp" {
		return mcp.Serve(svc, os.Stdin, os.Stdout)
	}
	return serveHTTP(svc)
}

func serveHTTP(svc *core.Service) error {
	port := os.Getenv("PORT")
	if port == "" {
		return errors.New("PORT is required")
	}
	ln, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", port))
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler:                      httpapi.New(svc),
		ReadHeaderTimeout:            10 * time.Second,
		ReadTimeout:                  time.Minute,
		IdleTimeout:                  2 * time.Minute,
		DisableGeneralOptionsHandler: true,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	go func() {
		<-ctx.Done()
		timeout, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		done <- srv.Shutdown(timeout)
	}()
	log.Printf("listening on %s", ln.Addr())
	if err := srv.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return <-done
}
