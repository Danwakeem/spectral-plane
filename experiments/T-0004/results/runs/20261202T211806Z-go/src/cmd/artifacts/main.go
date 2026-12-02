// Command artifacts runs the artifact service as "artifacts http" or
// "artifacts mcp".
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
	"strconv"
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
		return errors.New("DATA_DIR must be set")
	}
	store, err := fsstore.Open(dir)
	if err != nil {
		return fmt.Errorf("open DATA_DIR: %w", err)
	}
	svc := core.New(store)
	if args[0] == "mcp" {
		return mcp.Serve(svc, os.Stdin, os.Stdout)
	}
	return serveHTTP(svc, os.Getenv("PORT"))
}

func serveHTTP(svc *core.Service, port string) error {
	if _, err := strconv.ParseUint(port, 10, 16); err != nil {
		return fmt.Errorf("PORT must be a port number, got %q", port)
	}
	ln, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", port))
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler:                      httpapi.New(svc),
		ReadHeaderTimeout:            10 * time.Second,
		ReadTimeout:                  60 * time.Second,
		IdleTimeout:                  2 * time.Minute,
		DisableGeneralOptionsHandler: true,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		done <- srv.Shutdown(shutdown)
	}()
	log.Printf("listening on %s", ln.Addr())
	if err := srv.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return <-done
}
