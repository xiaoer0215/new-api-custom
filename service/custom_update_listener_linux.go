package service

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"golang.org/x/sys/unix"
)

// The control socket stays in the private, instance-locked update directory. A
// short-lived helper holds the listening file description (and its accept
// queue) across the managed child's exit, even with an older supervisor.
const listenerSocket = "listener.sock"

func ListenNativeHTTP(addr string) (net.Listener, error) {
	dir := linuxUpdater.store.dir
	if dir == "" {
		return net.Listen("tcp", addr)
	}
	listener, err := takeLinuxListener(dir)
	if errors.Is(err, os.ErrNotExist) || errors.Is(err, unix.ECONNREFUSED) {
		listener, err = net.Listen("tcp", addr)
	}
	if err != nil {
		return nil, err
	}
	tcp, ok := listener.(*net.TCPListener)
	if !ok || tcp.Addr().(*net.TCPAddr).Port != linuxUpdater.port {
		listener.Close()
		return nil, errors.New("unexpected HTTP listener in update handoff")
	}
	linuxUpdater.listener = tcp
	return tcp, nil
}

func takeLinuxListener(dir string) (net.Listener, error) {
	conn, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, listenerSocket), Net: "unix"})
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
	oob := make([]byte, unix.CmsgSpace(4))
	_, n, flags, _, err := conn.ReadMsgUnix(make([]byte, 1), oob)
	if err != nil {
		return nil, err
	}
	messages, err := unix.ParseSocketControlMessage(oob[:n])
	if err != nil || flags&unix.MSG_CTRUNC != 0 || len(messages) != 1 {
		return nil, errors.New("missing update listener")
	}
	rights, err := unix.ParseUnixRights(&messages[0])
	if err != nil || len(rights) != 1 {
		return nil, errors.New("invalid update listener")
	}
	file := os.NewFile(uintptr(rights[0]), "update-http")
	defer file.Close()
	return net.FileListener(file)
}

func holdLinuxListener(s linuxReleaseStore, path, target string, tcp *net.TCPListener) (*exec.Cmd, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	probe := exec.CommandContext(ctx, path, "--version")
	probe.Env = append(os.Environ(), "NEW_API_PROBE_LISTENER=1")
	output, err := probe.Output()
	if err != nil {
		return nil, fmt.Errorf("check release before switching: %w", err)
	}
	// Older releases print just the version and bind their own listener.
	if strings.TrimSpace(string(output)) == target {
		return nil, nil
	}
	if strings.TrimSpace(string(output)) != "listener-v1 "+target {
		return nil, errors.New("unexpected release version during listener check")
	}

	addr := &net.UnixAddr{Name: filepath.Join(s.dir, listenerSocket), Net: "unix"}
	// This is called only by the serving instance, after it took any prior
	// listener. Remove the socket name left by a killed helper.
	if err := os.Remove(addr.Name); err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	socket, err := net.ListenUnix("unix", addr)
	if err != nil {
		return nil, err
	}
	defer socket.Close()
	control, err := socket.File()
	if err != nil {
		return nil, err
	}
	defer control.Close()
	httpFile, err := tcp.File()
	if err != nil {
		return nil, err
	}
	defer httpFile.Close()
	guard := exec.Command("/proc/self/exe", "--hold-update-listener")
	guard.ExtraFiles = []*os.File{httpFile, control}
	guard.Stdout, guard.Stderr = os.Stdout, os.Stderr
	guard.Env = append(os.Environ(), "NEW_API_LISTENER_HOLD_SECONDS="+strconv.Itoa(common.GetEnvOrDefault("SHUTDOWN_TIMEOUT_SECONDS", 120)+180))
	if err = guard.Start(); err != nil {
		return nil, err
	}
	socket.SetUnlinkOnClose(false)
	go func() { _ = guard.Wait() }()
	return guard, nil
}

func serveLinuxListenerHandoff() error {
	httpFile := os.NewFile(3, "update-http")
	control := os.NewFile(4, "update-control")
	defer httpFile.Close()
	defer control.Close()
	listener, err := net.FileListener(control)
	if err != nil {
		return err
	}
	defer listener.Close()
	socket, ok := listener.(*net.UnixListener)
	if !ok {
		return errors.New("expected update control socket")
	}
	_ = socket.SetDeadline(time.Now().Add(time.Duration(common.GetEnvOrDefault("NEW_API_LISTENER_HOLD_SECONDS", 300)) * time.Second))
	conn, err := socket.AcceptUnix()
	if err != nil {
		return err
	}
	defer conn.Close()
	_, _, err = conn.WriteMsgUnix([]byte{1}, unix.UnixRights(int(httpFile.Fd())), nil)
	return err
}
