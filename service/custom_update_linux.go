package service

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
)

// The packaged executable is the immutable bootstrap. A single atomic manifest
// selects the running file, the last known good file, and an optional trial.
type linuxReleaseState struct {
	Base, Current, Previous, Pending, Phase string
	Port                                    int
}

type linuxReleaseStore struct {
	dir, exe, base string
}

func (s linuxReleaseStore) binary(tag string) string {
	if tag == s.base {
		return s.exe
	}
	return filepath.Join(s.dir, "release-"+tag)
}

func (s linuxReleaseStore) read() (state linuxReleaseState, err error) {
	data, err := os.ReadFile(filepath.Join(s.dir, "state.json"))
	if errors.Is(err, os.ErrNotExist) {
		return linuxReleaseState{Base: s.base, Current: s.base, Phase: "ready"}, nil
	}
	if err != nil {
		return state, err
	}
	if err = common.Unmarshal(data, &state); err != nil {
		return state, err
	}
	for _, tag := range []string{state.Base, state.Current, state.Previous, state.Pending} {
		if tag != "" && (!forkTag.MatchString(tag) || len(tag) > 128) {
			return state, errors.New("invalid stored version")
		}
	}
	if state.Base != s.base {
		// Explicit installation of another image/binary takes precedence over its old overlay.
		return linuxReleaseState{Base: s.base, Current: s.base, Phase: "ready"}, nil
	}
	if state.Current == "" {
		return state, errors.New("missing installed version")
	}
	return state, nil
}

func (s linuxReleaseStore) save(state linuxReleaseState) error {
	data, err := common.Marshal(state)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(s.dir, "manifest-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(data)
	if err = errors.Join(err, tmp.Sync(), tmp.Close()); err != nil {
		return err
	}
	if err = os.Rename(tmp.Name(), filepath.Join(s.dir, "state.json")); err != nil {
		return err
	}
	dir, err := os.Open(s.dir)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

func (s linuxReleaseStore) prune(state linuxReleaseState) {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return
	}
	for _, entry := range entries {
		name := entry.Name()
		tag, release := strings.CutPrefix(name, "release-")
		obsolete := release && forkTag.MatchString(tag) && tag != state.Current && tag != state.Previous && tag != state.Pending
		if entry.Type().IsRegular() && (obsolete || strings.HasPrefix(name, "download-") || strings.HasPrefix(name, "manifest-")) {
			if err := os.Remove(filepath.Join(s.dir, name)); err != nil {
				common.SysError(err.Error())
			}
		}
	}
}

var linuxUpdater struct {
	store              linuxReleaseStore
	port               int
	shutdown           chan<- struct{}
	listener           *net.TCPListener
	active             atomic.Bool
	storageUnavailable bool
}

func InitNativeUpdate(port string, shutdown chan<- struct{}) {
	dir := os.Getenv("NEW_API_MANAGED_RELEASE_DIR")
	if dir == "" || os.Getenv("CUSTOM_UPDATE_SOCKET") != "" || os.Getenv("CUSTOM_UPDATE_NATIVE_DISABLED") == "true" {
		return
	}
	n, err := strconv.Atoi(port)
	if err != nil || n < 1 || n > 65535 {
		return
	}
	linuxUpdater.store = linuxReleaseStore{dir: dir, exe: os.Getenv("NEW_API_BOOTSTRAP_EXE"), base: os.Getenv("NEW_API_BOOTSTRAP_VERSION")}
	linuxUpdater.port, linuxUpdater.shutdown = n, shutdown
}

func nativeUpdateStatus(status *CustomUpdateStatus) {
	store := linuxUpdater.store
	if store.dir == "" {
		if linuxUpdater.storageUnavailable {
			status.Phase = "native_storage_unavailable"
		}
		return
	}
	state, err := store.read()
	if err != nil {
		status.Phase = "unavailable"
		return
	}
	status.Phase = state.Phase
	if linuxUpdater.active.Load() || state.Pending != "" {
		status.Updating, status.Phase, status.UpdateStage = true, "running", "downloading"
		if state.Pending != "" {
			status.UpdateStage = "switching"
		}
		return
	}
	status.WorkerReady = state.Current == common.Version
	tag := state.Previous
	if tag == "" {
		tag = state.Current
	}
	path := store.binary(tag)
	if fi, err := os.Stat(path); err == nil && fi.Mode().IsRegular() {
		size := fi.Size()
		status.BackupStorage = &rollbackStorage{Path: path, Bytes: &size}
		status.PreviousVersion = state.Previous
		status.RollbackAvailable = status.WorkerReady && state.Previous != ""
	}
}

func queueNativeUpdate(repo, action, target string) error {
	if !linuxUpdater.active.CompareAndSwap(false, true) {
		return ErrCustomUpdateConflict
	}
	store := linuxUpdater.store
	state, err := store.read()
	if err != nil || state.Pending != "" || state.Current != common.Version || !forkTag.MatchString(target) ||
		(action == "rollback" && target != state.Previous) {
		linuxUpdater.active.Store(false)
		return ErrCustomUpdateConflict
	}
	go func() {
		if err := store.stage(state, repo, action, target, linuxUpdater.port); err != nil {
			common.SysError(fmt.Sprintf("Linux custom update: %v", err))
			state.Phase = "failed"
			if err := store.save(state); err != nil {
				common.SysError(err.Error())
			}
			linuxUpdater.active.Store(false)
			return
		}
		linuxUpdater.shutdown <- struct{}{}
	}()
	return nil
}

func (s linuxReleaseStore) stage(state linuxReleaseState, repo, action, target string, port int) error {
	path := s.binary(target)
	if action == "apply" && target != s.base {
		// Never expose a partial download under a selectable release name.
		tmp := filepath.Join(s.dir, "download-incoming")
		if err := os.Remove(tmp); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		defer os.Remove(tmp)
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
		defer cancel()
		if err := downloadNativeUpdate(ctx, repo, target, tmp); err != nil {
			return err
		}
		if err := os.Rename(tmp, path); err != nil {
			return err
		}
	}
	if info, err := os.Stat(path); err != nil || !info.Mode().IsRegular() || info.Mode()&0111 == 0 {
		return errors.New("release executable unavailable")
	}
	state.Pending, state.Port, state.Phase = target, port, "running"
	if linuxUpdater.listener != nil {
		// Older releases bind the service port themselves. Probe with their
		// existing --version entry point so rollback to them still works.
		guard, err := holdLinuxListener(s, path, target, linuxUpdater.listener)
		if err != nil {
			return err
		}
		if guard != nil {
			err = s.save(state)
			if err != nil {
				_ = guard.Process.Kill()
			}
			return err
		}
	}
	return s.save(state)
}

func linuxUpdatesSupported() bool {
	return (runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64") && forkTag.MatchString(common.Version) &&
		os.Getenv("CUSTOM_UPDATE_SOCKET") == "" && os.Getenv("CUSTOM_UPDATE_NATIVE_DISABLED") != "true"
}
