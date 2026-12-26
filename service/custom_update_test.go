package service

import (
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCustomUpdateDefaultRepository(t *testing.T) {
	t.Setenv("CUSTOM_UPDATE_REPOSITORY", "")
	t.Setenv("CUSTOM_UPDATE_SOCKET", "")
	status := CustomUpdateStatusSnapshot(t.Context(), false)
	require.True(t, status.Configured)
	require.Equal(t, "xiaoer0215/new-api-custom", status.Repository)
	assert.Equal(t, "worker_unconfigured", status.Phase)
	assert.False(t, status.WorkerReady)
}

func TestCustomReleaseHotfixOrdering(t *testing.T) {
	release, err := selectLatestCustomRelease(strings.NewReader(`[
		{"tag_name":"v1.0.22"},
		{"tag_name":"v1.0.22.1"},
		{"tag_name":"v1.0.22.1.2"}
	]`))
	require.NoError(t, err)
	require.Equal(t, "v1.0.22.1", release.Tag)
	assert.True(t, newerRelease("v1.0.23", release.Tag))
	assert.False(t, newerRelease("v1.0.22", release.Tag))
}

func TestCustomReleaseNotesMatchLatestPublishedVersion(t *testing.T) {
	release, err := selectLatestCustomRelease(strings.NewReader(`[
		{"tag_name":"v1.0.7","body":"Draft notes","draft":true},
		{"tag_name":"v1.0.5","body":"Earlier notes"},
		{"tag_name":"v1.0.6","body":"- Update progress details"},
		{"tag_name":"nightly","body":"Nightly notes"}
	]`))
	require.NoError(t, err)
	assert.Equal(t, "v1.0.6", release.Tag)
	assert.Equal(t, "- Update progress details", release.Notes)
}

func TestCustomReleaseHistoryReturnsLatestAndFiveNewestPreviousVersions(t *testing.T) {
	release, previous, err := selectCustomReleaseHistory(strings.NewReader(`[
		{"tag_name":"v1.0.2","body":"Older"},
		{"tag_name":"v1.0.9","body":"Latest notes"},
		{"tag_name":"v1.0.8"},
		{"tag_name":"v1.0.7"},
		{"tag_name":"v1.0.6"},
		{"tag_name":"v1.0.5"},
		{"tag_name":"v1.0.4"},
		{"tag_name":"v1.0.8"},
		{"tag_name":"v1.1.0","draft":true},
		{"tag_name":"nightly"}
	]`))
	require.NoError(t, err)
	assert.Equal(t, "v1.0.9", release.Tag)
	assert.Equal(t, "Latest notes", release.Notes)
	assert.Equal(t, []string{"v1.0.8", "v1.0.7", "v1.0.6", "v1.0.5", "v1.0.4"}, previous)
}

func TestCustomReleaseHistoryWithoutEarlierVersionsReturnsEmptyList(t *testing.T) {
	latest, previous, err := selectCustomReleaseHistory(strings.NewReader(`[
		{"tag_name":"v1.0.40-beta.2"}
	]`))
	require.NoError(t, err)
	require.Equal(t, "v1.0.40-beta.2", latest.Tag)
	require.NotNil(t, previous)
	assert.Empty(t, previous)
}

func TestCustomReleaseApplyAllowsLatestAndFivePreviousOnly(t *testing.T) {
	status := CustomUpdateStatus{
		CurrentVersion:   "v1.0.3",
		LatestVersion:    "v1.0.9",
		UpdateAvailable:  true,
		PreviousReleases: []string{"v1.0.8", "v1.0.7", "v1.0.6", "v1.0.5", "v1.0.4"},
	}
	for _, target := range []string{"v1.0.9", "v1.0.8", "v1.0.4"} {
		assert.True(t, customReleaseTargetAvailable(status, target), target)
	}
	for _, target := range []string{"v1.0.3", "v1.0.2", "v0.9.9", ""} {
		assert.False(t, customReleaseTargetAvailable(status, target), target)
	}
	status.UpdateAvailable = false
	assert.False(t, customReleaseTargetAvailable(status, "v1.0.9"))
}

func TestCustomRollbackUsesLocalWorkerWithoutReleaseLookup(t *testing.T) {
	// The default Windows Go test directory may exceed the Unix socket path limit.
	dir, err := os.MkdirTemp(os.TempDir(), "cu")
	require.NoError(t, err)
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	path := filepath.Join(dir, "s")
	listener, err := net.Listen("unix", path)
	require.NoError(t, err)
	const repo = "owner/project"
	t.Setenv("CUSTOM_UPDATE_SOCKET", path)
	t.Setenv("CUSTOM_UPDATE_REPOSITORY", repo)
	mux := http.NewServeMux()
	mux.HandleFunc("/status", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"repository":"owner/project","phase":"completed","previous":"v1.0.0"}`))
	})
	received := make(chan map[string]string, 1)
	mux.HandleFunc("/rollback", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]string
		if r.Method != "POST" || common.DecodeJson(r.Body, &body) != nil {
			w.WriteHeader(400)
			return
		}
		received <- body
		w.WriteHeader(http.StatusAccepted)
	})
	server := http.Server{Handler: mux}
	go func() { _ = server.Serve(listener) }()
	t.Cleanup(func() { _ = server.Close() })
	require.ErrorIs(t, QueueCustomUpdate(t.Context(), "rollback", "v0.9.0"), ErrCustomUpdateConflict)
	require.NoError(t, QueueCustomUpdate(t.Context(), "rollback", "v1.0.0"))
	assert.Equal(t, map[string]string{"repository": repo, "version": "v1.0.0"}, <-received)
}
