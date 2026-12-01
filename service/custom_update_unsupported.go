//go:build !windows

package service

func RunNativeUpdateHelper() bool { return false }

func InitNativeUpdate(string, chan<- struct{}) {}

func nativeUpdateStatus(*CustomUpdateStatus) {}

func queueNativeUpdate(string, string, string) error { return ErrCustomUpdateConflict }
