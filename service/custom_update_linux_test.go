package service

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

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
