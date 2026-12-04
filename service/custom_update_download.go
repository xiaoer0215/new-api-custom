//go:build linux || windows

package service

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"runtime"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const nativeUpdateMaxAsset = 512 << 20

func downloadNativeUpdate(ctx context.Context, repo, target, stage string) error {
	if !forkRepo.MatchString(repo) || !forkTag.MatchString(target) {
		return ErrCustomUpdateConflict
	}
	client := &http.Client{
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			host := req.URL.Hostname()
			if len(via) > 5 || req.URL.Scheme != "https" || req.URL.User != nil ||
				(req.URL.Port() != "" && req.URL.Port() != "443") ||
				(host != "release-assets.githubusercontent.com" && host != "objects.githubusercontent.com") {
				return errors.New("unexpected GitHub release download redirect")
			}
			req.Header.Del("Authorization")
			return nil
		},
	}
	res, err := customReleaseRequest(ctx, repo, "/releases/tags/"+url.PathEscape(target), "application/vnd.github+json", client)
	if err != nil {
		return err
	}
	var release struct {
		TagName string `json:"tag_name"`
		Draft   bool
		Assets  []struct {
			ID   int64
			Name string
			Size int64
		}
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return fmt.Errorf("GitHub release lookup returned %d", res.StatusCode)
	}
	err = common.DecodeJson(io.LimitReader(res.Body, 2<<20), &release)
	res.Body.Close()
	if err != nil {
		return err
	}
	if release.TagName != target || release.Draft {
		return errors.New("unexpected GitHub release")
	}
	filename := "new-api-" + target
	if runtime.GOOS == "windows" {
		filename += ".exe"
	} else if runtime.GOARCH == "arm64" {
		filename = "new-api-arm64-" + target
	}
	var checksumID, binaryID, binarySize int64
	for _, asset := range release.Assets {
		switch asset.Name {
		case "checksums-" + runtime.GOOS + ".txt":
			checksumID = asset.ID
		case filename:
			binaryID, binarySize = asset.ID, asset.Size
		}
	}
	if checksumID <= 0 || binaryID <= 0 || binarySize <= 0 || binarySize > nativeUpdateMaxAsset {
		return errors.New("release lacks a supported platform executable or checksum")
	}
	asset := func(id int64) (*http.Response, error) {
		res, err := customReleaseRequest(ctx, repo, "/releases/assets/"+strconv.FormatInt(id, 10), "application/octet-stream", client)
		if err != nil {
			return nil, err
		}
		if res.StatusCode != http.StatusOK {
			res.Body.Close()
			return nil, fmt.Errorf("GitHub asset download returned %d", res.StatusCode)
		}
		return res, nil
	}
	res, err = asset(checksumID)
	if err != nil {
		return err
	}
	checksums, err := io.ReadAll(io.LimitReader(res.Body, (64<<10)+1))
	res.Body.Close()
	if err != nil {
		return err
	}
	digest, err := nativeUpdateChecksum(checksums, filename)
	if err != nil {
		return err
	}
	res, err = asset(binaryID)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	file, err := os.OpenFile(stage, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		return err
	}
	hash := sha256.New()
	size, copyErr := io.Copy(io.MultiWriter(file, hash), io.LimitReader(res.Body, binarySize+1))
	if err := errors.Join(copyErr, file.Sync(), file.Close()); err != nil {
		return err
	}
	if size != binarySize || hex.EncodeToString(hash.Sum(nil)) != digest {
		return errors.New("release size or SHA-256 checksum does not match")
	}
	return nil
}

func nativeUpdateChecksum(data []byte, filename string) (string, error) {
	if len(data) > 64<<10 {
		return "", errors.New("release checksum file is too large")
	}
	var digest string
	for _, line := range strings.Split(string(data), "\n") {
		parts := strings.Fields(line)
		if len(parts) != 2 || strings.TrimPrefix(parts[1], "*") != filename {
			continue
		}
		decoded, err := hex.DecodeString(parts[0])
		if err != nil || len(decoded) != sha256.Size || digest != "" {
			return "", errors.New("invalid or duplicate release checksum")
		}
		digest = strings.ToLower(parts[0])
	}
	if digest == "" {
		return "", errors.New("platform executable is missing from the checksum file")
	}
	return digest, nil
}
