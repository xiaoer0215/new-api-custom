package service

import (
	"bufio"
	"context"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

const logExportLifetime = time.Hour
const logExportDiskBudget = 1 << 30

// The job list and short-lived result files belong to this gateway instance.
// Neither the local filename nor an access credential is exposed in responses.
type LogExportJob struct {
	ID        string          `json:"id"`
	Status    string          `json:"status"`
	CreatedAt int64           `json:"created_at"`
	ExpiresAt int64           `json:"expires_at,omitempty"`
	Processed int64           `json:"processed"`
	Total     int64           `json:"total"`
	Error     string          `json:"error,omitempty"`
	Filter    model.LogFilter `json:"filter"`
}

type backgroundLogExport struct {
	LogExportJob
	owner, role int
	all         bool
	path        string
	size        int64
	cancel      context.CancelFunc
}

var logExportJobs = struct {
	sync.Mutex
	byID    map[string]*backgroundLogExport
	workers chan struct{}
	bytes   atomic.Int64
}{byID: make(map[string]*backgroundLogExport), workers: make(chan struct{}, 4)}

func (job *backgroundLogExport) visible(owner, role int, all bool, now int64) bool {
	return job != nil && job.owner == owner && job.all == all && (!all || role >= job.role) &&
		(job.ExpiresAt == 0 || now < job.ExpiresAt)
}

func ListLogExports(owner, role int, all bool) []LogExportJob {
	now := common.GetTimestamp()
	result := make([]LogExportJob, 0)
	logExportJobs.Lock()
	for _, job := range logExportJobs.byID {
		if job.visible(owner, role, all, now) {
			result = append(result, job.LogExportJob)
		}
	}
	logExportJobs.Unlock()
	sort.Slice(result, func(i, j int) bool { return result[i].CreatedAt > result[j].CreatedAt })
	return result
}

func StartLogExport(owner, role int, all bool, filter model.LogFilter) (LogExportJob, error) {
	var empty LogExportJob
	release, ok, err := AcquireLogExportLock(owner)
	if err != nil {
		return empty, common.NewMessage("Failed to export logs")
	}
	if !ok {
		return empty, common.NewMessage("Another log export is running. Try again after it finishes.")
	}
	select {
	case logExportJobs.workers <- struct{}{}:
	default:
		release()
		return empty, common.NewMessage("All export workers are busy. Try again later.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	state := LogExportJob{ID: common.GetUUID(), Status: "running", CreatedAt: common.GetTimestamp(), Filter: filter}
	job := &backgroundLogExport{LogExportJob: state, owner: owner, role: role, all: all, cancel: cancel}
	logExportJobs.Lock()
	logExportJobs.byID[state.ID] = job
	logExportJobs.Unlock()
	go func() {
		defer func() { <-logExportJobs.workers }()
		defer release()
		defer cancel()
		job.run(ctx)
	}()
	return state, nil
}

func CancelLogExport(owner, role int, all bool, id string) bool {
	logExportJobs.Lock()
	defer logExportJobs.Unlock()
	job := logExportJobs.byID[id]
	if !job.visible(owner, role, all, common.GetTimestamp()) || job.Status != "running" {
		return false
	}
	job.cancel()
	return true
}

func OpenLogExport(owner, role int, all bool, id string, maxRange int64) (*os.File, error) {
	logExportJobs.Lock()
	defer logExportJobs.Unlock()
	job := logExportJobs.byID[id]
	if !job.visible(owner, role, all, common.GetTimestamp()) || job.Status != "succeeded" ||
		job.Filter.EndTimestamp-job.Filter.StartTimestamp > maxRange {
		return nil, os.ErrNotExist
	}
	return os.Open(job.path)
}

func removeLogExport(path string, size int64) {
	if path == "" {
		return
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		common.SysError(common.LogText("failed to remove expired log export: %s", err.Error()))
		time.AfterFunc(time.Minute, func() { removeLogExport(path, size) })
		return
	}
	logExportJobs.bytes.Add(-size)
}

func expireLogExport(id string, now int64) {
	logExportJobs.Lock()
	job := logExportJobs.byID[id]
	if job == nil || job.ExpiresAt == 0 || job.ExpiresAt > now {
		logExportJobs.Unlock()
		return
	}
	delete(logExportJobs.byID, id)
	logExportJobs.Unlock()
	removeLogExport(job.path, job.size)
}

var errExportFull = errors.New("log export size limit reached")

func (job *backgroundLogExport) run(ctx context.Context) {
	var path string
	var size, processed int64
	var err error
	defer func() {
		if recover() != nil {
			err = errors.New("log export failed unexpectedly")
		}
		logExportJobs.Lock()
		switch {
		case errors.Is(ctx.Err(), context.Canceled):
			job.Status = "canceled"
		case ctx.Err() != nil:
			job.Status, job.Error = "failed", "Export timed out. Narrow the date range."
		case err != nil:
			job.Status, job.Error = "failed", "Failed to export logs"
			if errors.Is(err, errExportFull) {
				job.Error = "Export storage limit reached. Narrow the date range."
			}
		default:
			job.Status, job.path, job.size = "succeeded", path, size
			path = ""
		}
		job.ExpiresAt = time.Now().Add(logExportLifetime).Unix()
		job.Processed = processed
		job.cancel = nil
		logExportJobs.Unlock()
		removeLogExport(path, size)
		time.AfterFunc(logExportLifetime, func() { expireLogExport(job.ID, common.GetTimestamp()) })
	}()

	if ctx.Err() != nil {
		return
	}
	total, err := model.CountExportLogs(ctx, job.Filter, job.owner, job.all)
	if err != nil {
		return
	}
	logExportJobs.Lock()
	job.Total = total
	logExportJobs.Unlock()
	dir := filepath.Join(common.GetDiskCacheDir(), "log-exports")
	if err = os.MkdirAll(dir, 0700); err != nil {
		return
	}
	file, err := os.CreateTemp(dir, "usage-*.ndjson")
	if err != nil {
		return
	}
	path = file.Name()
	defer file.Close()
	writer := bufio.NewWriterSize(file, 64*1024)
	write := func(data []byte) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		n := int64(len(data) + 1)
		if logExportJobs.bytes.Add(n) > logExportDiskBudget {
			logExportJobs.bytes.Add(-n)
			return errExportFull
		}
		size += n
		if _, err := writer.Write(data); err != nil {
			return err
		}
		return writer.WriteByte('\n')
	}
	writeLog := func(row *model.Log) error {
		line, err := common.Marshal(row)
		if err != nil {
			return err
		}
		if err = write(line); err != nil {
			return err
		}
		processed++
		if processed%128 == 0 {
			logExportJobs.Lock()
			job.Processed = processed
			logExportJobs.Unlock()
		}
		return nil
	}
	if job.all {
		err = model.StreamAllLogs(ctx, job.Filter, job.role, writeLog)
	} else {
		err = model.StreamUserLogs(ctx, job.owner, job.Filter, writeLog)
	}
	if err != nil {
		return
	}
	end, err := common.Marshal(map[string]any{"success": true, "data": map[string]int64{"count": processed}})
	if err != nil {
		return
	}
	if err = write(end); err != nil {
		return
	}
	err = writer.Flush()
}

// Recover abandoned temporary files after an unclean shutdown. A live worker
// has a 30-minute deadline and a completed file has a one-hour lifetime.
func StartLogExportCleanup() {
	go func() {
		ticker := time.NewTicker(logExportLifetime)
		defer ticker.Stop()
		for {
			cleanupOrphanedLogExports()
			<-ticker.C
		}
	}()
}

func cleanupOrphanedLogExports() {
	dir := filepath.Join(common.GetDiskCacheDir(), "log-exports")
	entries, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		common.SysError(common.LogText("failed to scan expired log exports: %s", err.Error()))
		return
	}
	for _, entry := range entries {
		if !entry.Type().IsRegular() || !strings.HasPrefix(entry.Name(), "usage-") || !strings.HasSuffix(entry.Name(), ".ndjson") {
			continue
		}
		if info, err := entry.Info(); err == nil && time.Since(info.ModTime()) > 2*logExportLifetime {
			removeLogExport(filepath.Join(dir, entry.Name()), 0)
		}
	}
}
