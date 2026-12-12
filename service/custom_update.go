package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	version "github.com/hashicorp/go-version"
)

var forkRepo = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9][A-Za-z0-9_.-]*$`)
var forkTag = regexp.MustCompile(`^v[0-9]+\.[0-9]+\.[0-9]+(?:\.[0-9]+)?(?:-[A-Za-z0-9.-]+)?$`)
var ErrCustomUpdateConflict = errors.New("release selection or deployment state changed")
var errCustomReleaseAccess = errors.New("GitHub release access denied")
var errCustomReleaseRateLimit = errors.New("GitHub release rate limit reached")

type CustomUpdateStatus struct {
	Repository          string           `json:"repository"`
	CurrentVersion      string           `json:"current_version"`
	LatestVersion       string           `json:"latest_version,omitempty"`
	ReleaseNotes        string           `json:"release_notes,omitempty"`
	PreviousVersion     string           `json:"previous_version,omitempty"`
	BackupStorage       *rollbackStorage `json:"backup_storage,omitempty"`
	Phase               string           `json:"phase"`
	UpdateStage         string           `json:"update_stage,omitempty"`
	Configured          bool             `json:"configured"`
	WorkerReady         bool             `json:"worker_ready"`
	UpdateAvailable     bool             `json:"update_available"`
	CheckFailed         bool             `json:"check_failed,omitempty"`
	CheckError          string           `json:"check_error,omitempty"`
	ReleaseAccessDenied bool             `json:"release_access_denied,omitempty"`
	RollbackAvailable   bool             `json:"rollback_available"`
	Updating            bool             `json:"updating"`
}

type workerStatus struct {
	BackupStorage *rollbackStorage `json:"backup_storage,omitempty"`
	Repository    string           `json:"repository"`
	Previous      string           `json:"previous"`
	Phase         string           `json:"phase"`
	Stage         string           `json:"stage"`
}

type rollbackStorage struct {
	Path  string `json:"path,omitempty"`
	Image string `json:"image,omitempty"`
	Bytes *int64 `json:"bytes,omitempty"`
}

func workerRequest(ctx context.Context, method, path string, body io.Reader) (*http.Response, error) {
	socket := os.Getenv("CUSTOM_UPDATE_SOCKET")
	if !filepath.IsAbs(socket) {
		return nil, errors.New("update socket unavailable")
	}
	transport := &http.Transport{DisableKeepAlives: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	client := http.Client{Transport: transport, Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	req, err := http.NewRequestWithContext(ctx, method, "http://worker"+path, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	return client.Do(req)
}

func CustomUpdateStatusSnapshot(ctx context.Context, check bool) CustomUpdateStatus {
	repo := strings.TrimSpace(os.Getenv("CUSTOM_UPDATE_REPOSITORY"))
	if repo == "" {
		repo = "xiaoer0215/new-api-custom"
	}
	status := CustomUpdateStatus{Repository: repo, CurrentVersion: common.Version, Configured: forkRepo.MatchString(repo), Phase: "unconfigured"}
	if !status.Configured {
		return status
	}
	status.Phase = "worker_unconfigured"
	if os.Getenv("CUSTOM_UPDATE_SOCKET") != "" {
		status.Phase = "unavailable"
		res, err := workerRequest(ctx, http.MethodGet, "/status", nil)
		if err == nil {
			defer res.Body.Close()
			var state workerStatus
			if res.StatusCode == http.StatusOK && common.DecodeJson(io.LimitReader(res.Body, 4096), &state) == nil && strings.EqualFold(state.Repository, repo) {
				status.WorkerReady = state.Phase == "ready" || state.Phase == "completed" || state.Phase == "failed"
				status.Phase = state.Phase
				status.PreviousVersion = state.Previous
				status.BackupStorage = state.BackupStorage
				status.Updating = state.Phase == "running"
				if status.Updating {
					status.UpdateStage = state.Stage
				}
				status.RollbackAvailable = status.WorkerReady && state.Previous != ""
			}
		}
	} else {
		nativeUpdateStatus(&status)
	}
	if check {
		release, err := latestCustomRelease(ctx, repo)
		status.LatestVersion = release.Tag
		status.ReleaseNotes = release.Notes
		status.CheckFailed = err != nil
		status.ReleaseAccessDenied = errors.Is(err, errCustomReleaseAccess)
		if errors.Is(err, errCustomReleaseRateLimit) {
			status.CheckError = "rate_limited"
		} else if status.ReleaseAccessDenied {
			status.CheckError = "access_denied"
		} else if err != nil {
			status.CheckError = "unavailable"
		}
		status.UpdateAvailable = newerRelease(release.Tag, status.CurrentVersion)
	}
	return status
}

func QueueCustomUpdate(ctx context.Context, action, target string) error {
	status := CustomUpdateStatusSnapshot(ctx, action == "apply")
	if !status.WorkerReady {
		return ErrCustomUpdateConflict
	}
	switch action {
	case "apply":
		if !status.UpdateAvailable || target != status.LatestVersion {
			return ErrCustomUpdateConflict
		}
	case "rollback":
		if !status.RollbackAvailable || target != status.PreviousVersion {
			return ErrCustomUpdateConflict
		}
	default:
		return ErrCustomUpdateConflict
	}
	if os.Getenv("CUSTOM_UPDATE_SOCKET") == "" {
		return queueNativeUpdate(status.Repository, action, target)
	}
	body, err := common.Marshal(map[string]string{"repository": status.Repository, "version": target})
	if err != nil {
		return err
	}
	res, err := workerRequest(ctx, http.MethodPost, "/"+action, bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusAccepted {
		return ErrCustomUpdateConflict
	}
	return nil
}

type customRelease struct {
	Tag   string `json:"tag_name"`
	Notes string `json:"body"`
	Draft bool   `json:"draft"`
}

func latestCustomRelease(ctx context.Context, repo string) (customRelease, error) {
	res, err := customReleaseRequest(ctx, repo, "/releases?per_page=100", "application/vnd.github+json", &http.Client{
		Timeout:       12 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	})
	if err != nil {
		return customRelease{}, errors.New("release lookup failed")
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusNotFound {
		return customRelease{}, errCustomReleaseAccess
	}
	if res.StatusCode == http.StatusTooManyRequests ||
		(res.StatusCode == http.StatusForbidden && res.Header.Get("X-RateLimit-Remaining") == "0") {
		return customRelease{}, errCustomReleaseRateLimit
	}
	if res.StatusCode == http.StatusForbidden {
		return customRelease{}, errCustomReleaseAccess
	}
	if res.StatusCode != http.StatusOK {
		return customRelease{}, fmt.Errorf("release lookup returned %d", res.StatusCode)
	}
	return selectLatestCustomRelease(res.Body)
}

func selectLatestCustomRelease(body io.Reader) (customRelease, error) {
	var releases []customRelease
	if err := common.DecodeJson(body, &releases); err != nil {
		return customRelease{}, err
	}
	var latest customRelease
	for _, release := range releases {
		if !release.Draft && len(release.Tag) <= 128 && forkTag.MatchString(release.Tag) && newerRelease(release.Tag, latest.Tag) {
			latest = release
		}
	}
	const maxReleaseNotesBytes = 128 * 1024
	if len(latest.Notes) > maxReleaseNotesBytes {
		end := maxReleaseNotesBytes
		for !utf8.RuneStart(latest.Notes[end]) {
			end--
		}
		latest.Notes = latest.Notes[:end]
	}
	latest.Notes = strings.TrimSpace(latest.Notes)
	return latest, nil
}

func customReleaseRequest(ctx context.Context, repo, path, accept string, client *http.Client) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/repos/"+repo+path, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	if token := os.Getenv("CUSTOM_UPDATE_GITHUB_TOKEN"); token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return client.Do(req)
}

func newerRelease(target, current string) bool {
	next, err := version.NewSemver(target)
	if err != nil {
		return false
	}
	old, err := version.NewSemver(current)
	return err != nil || next.GreaterThan(old)
}
