//go:build windows

package service

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/QuantumNous/new-api/common"
	"golang.org/x/sys/windows"
)

const nativeUpdateFlag = "--custom-update-helper"

type nativeUpdateState struct {
	Phase    string
	Stage    string
	Previous string
	Backup   string
}

type nativeUpdateJob struct {
	Exe         string
	Stage       string
	Backup      string
	StateFile   string
	OldState    nativeUpdateState
	Current     string
	Target      string
	Port        string
	WaitSeconds uint32
	Args        []string
}

var nativeUpdater struct {
	exe      string
	port     string
	shutdown chan<- struct{}
	active   atomic.Bool
	stage    atomic.Pointer[string]
}

func InitNativeUpdate(port string, shutdown chan<- struct{}) {
	if runtime.GOARCH != "amd64" || os.Getenv("CUSTOM_UPDATE_SOCKET") != "" ||
		os.Getenv("CUSTOM_UPDATE_NATIVE_DISABLED") == "true" {
		return
	}
	if number, err := strconv.Atoi(port); err != nil || number < 1 || number > 65535 {
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	exe, err = filepath.EvalSymlinks(exe)
	if err != nil {
		return
	}
	dir := nativeUpdateDir(exe)
	if err := os.MkdirAll(dir, 0700); err != nil {
		common.SysError("cannot create Windows update directory: " + err.Error())
		return
	}
	probe, err := os.CreateTemp(dir, "write-check-*")
	if err != nil {
		common.SysError("cannot write Windows update directory: " + err.Error())
		return
	}
	probe.Close()
	os.Remove(probe.Name())
	nativeUpdater.exe, nativeUpdater.port, nativeUpdater.shutdown = exe, port, shutdown
}

func nativeUpdateDir(exe string) string {
	return filepath.Join(filepath.Dir(exe), "."+filepath.Base(exe)+".update")
}

func readNativeUpdateState(path string) (nativeUpdateState, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nativeUpdateState{Phase: "ready"}, nil
	}
	var state nativeUpdateState
	if err == nil {
		err = common.Unmarshal(data, &state)
	}
	return state, err
}

func nativeUpdateStatus(status *CustomUpdateStatus) {
	if nativeUpdater.exe == "" {
		return
	}
	state, err := readNativeUpdateState(filepath.Join(nativeUpdateDir(nativeUpdater.exe), "state.json"))
	if err != nil {
		status.Phase = "unavailable"
		return
	}
	status.Phase = state.Phase
	status.Updating = nativeUpdater.active.Load() || state.Phase == "running"
	if status.Updating {
		status.Phase = "running"
		status.UpdateStage = state.Stage
		if nativeUpdater.active.Load() {
			if stage := nativeUpdater.stage.Load(); stage != nil {
				status.UpdateStage = *stage
			}
		}
		return
	}
	status.WorkerReady = state.Phase == "ready" || state.Phase == "completed" || state.Phase == "failed"
	status.PreviousVersion = state.Previous
	if status.WorkerReady && state.Previous == "" {
		if info, err := os.Stat(nativeUpdater.exe); err == nil {
			size := info.Size()
			status.BackupStorage = &rollbackStorage{Path: nativeUpdateDir(nativeUpdater.exe), Bytes: &size}
		}
	}
	if status.WorkerReady && state.Previous != "" && state.Backup != "" {
		info, err := os.Stat(state.Backup)
		status.RollbackAvailable = err == nil && info.Mode().IsRegular()
		if status.RollbackAvailable {
			size := info.Size()
			status.BackupStorage = &rollbackStorage{Path: state.Backup, Bytes: &size}
		}
	}
}

func queueNativeUpdate(repo, action, target string) error {
	if !nativeUpdater.active.CompareAndSwap(false, true) {
		return ErrCustomUpdateConflict
	}
	stage := "preparing"
	nativeUpdater.stage.Store(&stage)
	go func() {
		if err := prepareNativeUpdate(repo, action, target); err != nil {
			common.SysError("Windows custom update: " + err.Error())
			nativeUpdater.stage.Store(nil)
			nativeUpdater.active.Store(false)
		}
	}()
	return nil
}

func prepareNativeUpdate(repo, action, target string) (err error) {
	exe := nativeUpdater.exe
	dir := nativeUpdateDir(exe)
	statePath := filepath.Join(dir, "state.json")
	state, err := readNativeUpdateState(statePath)
	if err != nil {
		return err
	}
	if state.Phase == "running" || state.Phase == "recovery_failed" ||
		(action == "rollback" && (state.Previous != target || state.Backup == "")) {
		return ErrCustomUpdateConflict
	}
	work, err := os.MkdirTemp(dir, "switch-")
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			if stateErr := writeNativeUpdateState(statePath, nativeUpdateState{
				Phase: "failed", Previous: state.Previous, Backup: state.Backup,
			}); stateErr != nil {
				common.SysError("cannot record Windows update failure: " + stateErr.Error())
			}
			os.RemoveAll(work)
		}
	}()
	stage := filepath.Join(work, "incoming.exe")
	if action == "apply" {
		downloading := "downloading"
		nativeUpdater.stage.Store(&downloading)
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
		defer cancel()
		if err = downloadNativeUpdate(ctx, repo, target, stage); err != nil {
			return err
		}
	} else if err = copyNativeUpdateFile(state.Backup, stage); err != nil {
		return err
	}
	backup := filepath.Join(work, "previous.exe")
	helper := filepath.Join(work, "helper.exe")
	if err = copyNativeUpdateFile(exe, backup); err != nil {
		return err
	}
	if err = copyNativeUpdateFile(exe, helper); err != nil {
		return err
	}
	waitSeconds := uint32(max(0, min(common.GetEnvOrDefault("SHUTDOWN_TIMEOUT_SECONDS", 120), 3600)) + 30)
	job := nativeUpdateJob{Exe: exe, Stage: stage, Backup: backup, StateFile: statePath,
		OldState: state, Current: common.Version, Target: target, Port: nativeUpdater.port,
		WaitSeconds: waitSeconds, Args: os.Args[1:]}
	jobJSON, err := common.Marshal(job)
	if err != nil {
		return err
	}
	var cmd *exec.Cmd
	defer func() {
		if err != nil && cmd != nil && cmd.Process != nil {
			cmd.Process.Kill()
			cmd.Wait()
		}
	}()
	cmd = detachedNativeCommand(helper, nativeUpdateFlag, strconv.Itoa(os.Getpid()))
	cmd.Stdin = strings.NewReader(string(jobJSON))
	ready, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	defer ready.Close()
	if err = cmd.Start(); err != nil {
		return err
	}
	result := make(chan error, 1)
	go func() {
		marker, err := bufio.NewReader(ready).ReadByte()
		if err == nil && marker != 1 {
			err = errors.New("invalid Windows updater startup response")
		}
		result <- err
	}()
	select {
	case err = <-result:
		if err != nil {
			return err
		}
	case <-time.After(10 * time.Second):
		return errors.New("Windows updater did not start")
	}
	if err = writeNativeUpdateState(statePath, nativeUpdateState{Phase: "running", Stage: "switching", Previous: state.Previous, Backup: state.Backup}); err != nil {
		return err
	}
	nativeUpdater.stage.Store(nil)
	go cmd.Wait()
	nativeUpdater.shutdown <- struct{}{}
	return nil
}

func detachedNativeCommand(exe string, args ...string) *exec.Cmd {
	cmd := exec.Command(exe, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NEW_PROCESS_GROUP | windows.DETACHED_PROCESS}
	return cmd
}

func RunNativeUpdateHelper() bool {
	if len(os.Args) != 3 || os.Args[1] != nativeUpdateFlag {
		return false
	}
	if err := runNativeUpdateHelper(); err != nil {
		log.Print(err)
		os.Exit(1)
	}
	return true
}

func runNativeUpdateHelper() error {
	pid, err := strconv.ParseUint(os.Args[2], 10, 32)
	if err != nil {
		return err
	}
	var job nativeUpdateJob
	if err := common.DecodeJson(io.LimitReader(os.Stdin, 64<<10), &job); err != nil {
		return err
	}
	parent, err := windows.OpenProcess(windows.SYNCHRONIZE|windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
	if err != nil {
		return err
	}
	defer windows.CloseHandle(parent)
	name := make([]uint16, 32768)
	size := uint32(len(name))
	if err = windows.QueryFullProcessImageName(parent, 0, &name[0], &size); err != nil {
		return err
	}
	parentExe, err := filepath.EvalSymlinks(windows.UTF16ToString(name[:size]))
	if err != nil || !strings.EqualFold(parentExe, job.Exe) {
		return errors.New("unexpected Windows updater parent executable")
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	work := filepath.Dir(self)
	dir := nativeUpdateDir(job.Exe)
	if !strings.EqualFold(filepath.Dir(work), dir) || !strings.HasPrefix(filepath.Base(work), "switch-") ||
		job.Stage != filepath.Join(work, "incoming.exe") || job.Backup != filepath.Join(work, "previous.exe") ||
		job.StateFile != filepath.Join(dir, "state.json") {
		return errors.New("unexpected Windows updater paths")
	}
	reportFailure := func(phase string) error {
		state := job.OldState
		state.Phase = phase
		return writeNativeUpdateState(job.StateFile, state)
	}
	reportRecovery := func() {
		state := job.OldState
		state.Phase, state.Stage = "running", "recovering"
		if err := writeNativeUpdateState(job.StateFile, state); err != nil {
			log.Print(err)
		}
	}
	logFile, err := os.OpenFile(filepath.Join(dir, "restart.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer logFile.Close()
	if _, err = os.Stdout.Write([]byte{1}); err != nil {
		return err
	}
	result, err := windows.WaitForSingleObject(parent, job.WaitSeconds*1000)
	if err != nil || result != windows.WAIT_OBJECT_0 {
		fmt.Fprintln(logFile, "previous process did not exit:", result, err)
		return reportFailure("failed")
	}
	if err := replaceNativeUpdateFile(job.Stage, job.Exe); err != nil {
		fmt.Fprintln(logFile, "replacement failed:", err)
		reportRecovery()
		err = startNativeReplacement(job, job.Current, logFile)
		if err != nil {
			fmt.Fprintln(logFile, "restart failed:", err)
			return reportFailure("recovery_failed")
		}
		return reportFailure("failed")
	}
	if err := startNativeReplacement(job, job.Target, logFile); err != nil {
		fmt.Fprintln(logFile, "updated process failed:", err)
		reportRecovery()
		if err := replaceNativeUpdateFile(job.Backup, job.Exe); err != nil {
			fmt.Fprintln(logFile, "restore failed:", err)
			return reportFailure("recovery_failed")
		}
		if err := startNativeReplacement(job, job.Current, logFile); err != nil {
			fmt.Fprintln(logFile, "restored process failed:", err)
			return reportFailure("recovery_failed")
		}
		return reportFailure("failed")
	}
	return writeNativeUpdateState(job.StateFile, nativeUpdateState{Phase: "completed", Previous: job.Current, Backup: job.Backup})
}

func startNativeReplacement(job nativeUpdateJob, expected string, output *os.File) error {
	cmd := detachedNativeCommand(job.Exe, job.Args...)
	cmd.Stdout, cmd.Stderr = output, output
	if err := cmd.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	defer client.CloseIdleConnections()
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	endpoint := "http://127.0.0.1:" + job.Port + "/api/status"
	for {
		select {
		case err := <-done:
			return fmt.Errorf("server exited before readiness: %v", err)
		case <-ctx.Done():
			if err := cmd.Process.Kill(); err != nil && !errors.Is(err, os.ErrProcessDone) {
				return fmt.Errorf("could not stop unhealthy server: %w", err)
			}
			<-done
			return errors.New("server readiness check timed out")
		case <-ticker.C:
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
			if err != nil {
				continue
			}
			res, err := client.Do(req)
			if err != nil {
				continue
			}
			var status struct {
				Success bool
				Data    struct{ Version string }
			}
			err = common.DecodeJson(io.LimitReader(res.Body, 1<<20), &status)
			res.Body.Close()
			if err == nil && res.StatusCode == http.StatusOK && status.Success && status.Data.Version == expected {
				select {
				case err := <-done:
					return fmt.Errorf("server exited during readiness: %v", err)
				default:
					return nil
				}
			}
		}
	}
}

func writeNativeUpdateState(path string, state nativeUpdateState) error {
	data, err := common.Marshal(state)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(path), "state-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, writeErr := file.Write(data)
	syncErr := file.Sync()
	closeErr := file.Close()
	if err := errors.Join(writeErr, syncErr, closeErr); err != nil {
		return err
	}
	return replaceNativeUpdateFile(file.Name(), path)
}

func replaceNativeUpdateFile(source, target string) error {
	from, err := windows.UTF16PtrFromString(source)
	if err != nil {
		return err
	}
	to, err := windows.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	return windows.MoveFileEx(from, to, windows.MOVEFILE_REPLACE_EXISTING|windows.MOVEFILE_WRITE_THROUGH)
}

func copyNativeUpdateFile(source, target string) error {
	input, err := os.Open(source)
	if err != nil {
		return err
	}
	defer input.Close()
	output, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(output, input)
	return errors.Join(copyErr, output.Sync(), output.Close())
}
