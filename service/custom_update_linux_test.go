package service

import (
	"bufio"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// holdLinuxListener relaunches the current executable with the helper argument.
// Dispatch it as the production main would when this executable is a test binary.
func init() {
	if len(os.Args) == 2 && os.Args[1] == "--hold-update-listener" && RunNativeUpdateHelper() {
		os.Exit(0)
	}
}

func TestLinuxUpdateServesQueuedRequestAfterListenerHandoff(t *testing.T) {
	store := linuxReleaseStore{dir: t.TempDir(), base: "v1.0.11"}
	t.Setenv("NEW_API_MANAGED_RELEASE_DIR", store.dir)
	old, err := net.ListenTCP("tcp4", &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1)})
	require.NoError(t, err)
	defer old.Close()
	addr := old.Addr().String()
	const target = "v1.0.12"
	program := store.binary(target)
	require.NoError(t, os.WriteFile(program, []byte("#!/bin/sh\necho "+target+"\n"), 0700))
	legacy, err := holdLinuxListener(store, program, target, old)
	require.NoError(t, err)
	require.Nil(t, legacy)
	require.NoError(t, os.WriteFile(program, []byte("#!/bin/sh\necho listener-v1 "+target+"\n"), 0700))
	guard, err := holdLinuxListener(store, program, target, old)
	require.NoError(t, err)
	require.NotNil(t, guard)
	t.Cleanup(func() { _ = guard.Process.Kill() })
	require.NoError(t, old.Close())
	// Model a reverse proxy sending a request while no application is accepting yet.
	conn, err := net.DialTimeout("tcp", addr, 3*time.Second)
	require.NoError(t, err)
	defer conn.Close()
	require.NoError(t, conn.SetDeadline(time.Now().Add(8*time.Second)))
	_, err = fmt.Fprint(conn, "GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
	require.NoError(t, err)
	next, err := takeLinuxListener(store.dir)
	require.NoError(t, err)
	assert.Equal(t, addr, next.Addr().String())
	server := http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })}
	defer server.Close()
	go server.Serve(next)
	resp, err := http.ReadResponse(bufio.NewReader(conn), nil)
	require.NoError(t, err)
	defer resp.Body.Close()
	assert.Equal(t, http.StatusNoContent, resp.StatusCode)
}

func TestLinuxUpdateRestoresHealthyReleaseAfterFailedStart(t *testing.T) {
	dir := t.TempDir()
	store := linuxReleaseStore{dir: dir, exe: filepath.Join(dir, "base"), base: "v1.0.8"}
	require.NoError(t, os.WriteFile(store.exe, []byte("#!/bin/sh\nexit 0\n"), 0700))
	require.NoError(t, os.WriteFile(store.binary("v1.0.9"), []byte("unusable executable"), 0700))
	state := linuxReleaseState{Base: store.base, Current: store.base, Pending: "v1.0.9", Phase: "running", Port: 3000}
	require.NoError(t, store.save(state))
	require.NoError(t, store.serve(nil))
	recovered, err := store.read()
	require.NoError(t, err)
	assert.Equal(t, store.base, recovered.Current)
	assert.Equal(t, "failed", recovered.Phase)
	assert.Empty(t, recovered.Pending)
	assert.NoFileExists(t, store.binary("v1.0.9"))
	assert.FileExists(t, store.exe)
}

func TestLinuxUpdateRollbackSurvivesRestartAndExplicitImageReplacement(t *testing.T) {
	store := linuxReleaseStore{dir: t.TempDir(), exe: "/new-api", base: "v1.0.8"}
	state := linuxReleaseState{Base: store.base, Current: "v1.0.10", Previous: "v1.0.9", Phase: "completed"}
	for _, tag := range []string{state.Current, state.Previous, "v1.0.7"} {
		require.NoError(t, os.WriteFile(store.binary(tag), []byte(tag), 0700))
	}
	require.NoError(t, store.save(state))
	store.prune(state)
	reloaded, err := store.read()
	require.NoError(t, err)
	require.Equal(t, state, reloaded)
	assert.NoFileExists(t, store.binary("v1.0.7"))
	assert.FileExists(t, store.binary(state.Current))
	require.NoError(t, store.stage(reloaded, "", "rollback", state.Previous, 3000))
	pending, err := store.read()
	require.NoError(t, err)
	assert.Equal(t, state.Previous, pending.Pending)
	assert.Equal(t, state.Current, pending.Current)
	store.base = "v1.0.11"
	reloaded, err = store.read()
	require.NoError(t, err)
	assert.Equal(t, store.base, reloaded.Current)
	assert.Empty(t, reloaded.Pending)
}
