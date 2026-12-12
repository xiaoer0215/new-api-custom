package upstreamsite

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNewAPIChannelGroupMatch(t *testing.T) {
	key := "sk-abcd12345678wxyz"
	rows := []newAPITokenWire{
		{Name: "other", Key: "abcd********wxyz", Group: "basic"},
		{Name: "relay", Key: "abcd********wxyz", Group: "pro"},
	}
	require.Equal(t, "pro", matchNewAPIChannelGroup(rows, key, "relay"))
	require.Empty(t, matchNewAPIChannelGroup(rows, key, ""))
	rows = append(rows, newAPITokenWire{Name: "relay", Key: "abcd********wxyz", Group: "other"})
	require.Empty(t, matchNewAPIChannelGroup(rows, key, "relay"))
	rows[0].Key, rows[0].Group = key, "auto"
	require.Equal(t, "auto", matchNewAPIChannelGroup(rows, key, "relay"))
}
