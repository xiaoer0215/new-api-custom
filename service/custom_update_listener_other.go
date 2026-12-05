//go:build !linux

package service

import "net"

func ListenNativeHTTP(addr string) (net.Listener, error) { return net.Listen("tcp", addr) }
