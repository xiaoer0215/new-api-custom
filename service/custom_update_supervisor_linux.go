package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"
	"time"

	"github.com/QuantumNous/new-api/common"
	"golang.org/x/sys/unix"
)

func RunNativeUpdateHelper() bool {
	if len(os.Args) == 2 && os.Getenv("NEW_API_MANAGED_RELEASE_DIR") != "" {
		switch {
		case os.Args[1] == "--version" && os.Getenv("NEW_API_PROBE_LISTENER") == "1":
			fmt.Println("listener-v1", common.Version)
			return true
		case os.Args[1] == "--hold-update-listener":
			if err := serveLinuxListenerHandoff(); err != nil {
				log.Fatalf("update listener handoff: %v", err)
			}
			return true
		}
	}
	if !linuxUpdatesSupported() || os.Getenv("NEW_API_MANAGED_RELEASE_DIR") != "" {
		return false
	}
	for _, arg := range os.Args[1:] {
		switch arg {
		case "-version", "--version", "-help", "--help", "-h":
			return false
		}
	}
	linuxUpdater.storageUnavailable = true
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	dir := os.Getenv("CUSTOM_UPDATE_DIR")
	if dir == "" {
		dir = filepath.Join(filepath.Dir(exe), "."+filepath.Base(exe)+".update")
	}
	if !filepath.IsAbs(dir) {
		log.Print("custom update requires an absolute storage directory")
		return false
	}
	dir = filepath.Join(dir, "linux-"+runtime.GOARCH)
	if err := os.MkdirAll(dir, 0700); err != nil {
		log.Printf("custom update storage unavailable: %v", err)
		return false
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 || info.Sys().(*syscall.Stat_t).Uid != uint32(os.Geteuid()) {
		log.Print("custom update storage requires a private directory owned by the service account")
		return false
	}
	lock, err := os.OpenFile(filepath.Join(dir, "instance.lock"), os.O_RDWR|os.O_CREATE, 0600)
	if err != nil {
		log.Printf("custom update storage unavailable: %v", err)
		return false
	}
	defer lock.Close()
	if err := unix.Flock(int(lock.Fd()), unix.LOCK_EX|unix.LOCK_NB); err != nil {
		log.Printf("custom update directory %s is in use or cannot be locked: %v", dir, err)
		return false
	}
	store := linuxReleaseStore{dir: dir, exe: exe, base: common.Version}
	state, err := store.read()
	if err != nil {
		log.Fatalf("cannot read installed release: %v", err)
	}
	if state.Pending != "" && state.Phase == "trial" {
		// Power loss or a supervisor crash during probation. Start the last healthy version.
		state.Pending, state.Phase = "", "failed"
	}
	if err := store.save(state); err != nil {
		log.Fatalf("cannot persist installed release: %v", err)
	}
	store.prune(state)
	signals := make(chan os.Signal, 2)
	signal.Notify(signals, syscall.SIGTERM, syscall.SIGINT)
	defer signal.Stop(signals)
	if err := store.serve(signals); err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) && exit.ExitCode() > 0 {
			os.Exit(exit.ExitCode())
		}
		log.Fatal(err)
	}
	return true
}

func (s linuxReleaseStore) serve(signals <-chan os.Signal) error {
	// Linux delivers Pdeathsig when the OS thread that started the child exits.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	for {
		state, err := s.read()
		if err != nil {
			return err
		}
		tag := state.Current
		if state.Pending != "" {
			tag = state.Pending
			state.Phase = "trial"
			if err := s.save(state); err != nil {
				return err
			}
		}
		child := exec.Command(s.binary(tag), os.Args[1:]...)
		child.Stdin, child.Stdout, child.Stderr = os.Stdin, os.Stdout, os.Stderr
		child.Env = append(os.Environ(), "NEW_API_MANAGED_RELEASE_DIR="+s.dir, "NEW_API_BOOTSTRAP_EXE="+s.exe, "NEW_API_BOOTSTRAP_VERSION="+s.base)
		child.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGKILL}
		err = child.Start()
		var done chan error
		if err == nil {
			done = make(chan error, 1)
			go func() { done <- child.Wait() }()
		}
		if state.Pending != "" {
			if err == nil {
				var stopping bool
				stopping, err = waitLinuxRelease(child, done, signals, state.Port, tag)
				if stopping {
					return err
				}
			}
			if err != nil {
				log.Printf("release %s failed readiness, restoring %s: %v", tag, state.Current, err)
				state.Pending, state.Phase = "", "failed"
				if err := s.save(state); err != nil {
					return err
				}
				s.prune(state)
				continue
			}
			state.Current, state.Previous, state.Pending, state.Phase = tag, state.Current, "", "completed"
			// Child still observes a trial manifest, so no second download can race cleanup.
			s.prune(state)
			if err := s.save(state); err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		select {
		case sig := <-signals:
			_ = child.Process.Signal(sig)
			return <-done
		case err = <-done:
			if err != nil {
				return err
			}
		}
		next, err := s.read()
		if err != nil || next.Pending == "" {
			return err
		}
	}
}

// On failure the candidate must have exited before the previous service binds the port.
func waitLinuxRelease(cmd *exec.Cmd, done <-chan error, signals <-chan os.Signal, port int, tag string) (bool, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	client := http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	defer client.CloseIdleConnections()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case sig := <-signals:
			_ = cmd.Process.Signal(sig)
			return true, <-done
		case err := <-done:
			return false, fmt.Errorf("process exited before readiness: %v", err)
		case <-ctx.Done():
			_ = cmd.Process.Kill()
			<-done
			return false, ctx.Err()
		case <-tick.C:
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:"+strconv.Itoa(port)+"/api/status", nil)
			if err != nil {
				return false, err
			}
			resp, err := client.Do(req)
			if err != nil {
				continue
			}
			var result struct {
				Success bool
				Data    struct{ Version string }
			}
			err = common.DecodeJson(io.LimitReader(resp.Body, 1<<20), &result)
			resp.Body.Close()
			if err == nil && resp.StatusCode == http.StatusOK && result.Success && result.Data.Version == tag {
				return false, nil
			}
		}
	}
}
