package common

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestConsoleEventsAudienceAndCoalescing(t *testing.T) {
	hub := consoleHub{users: make(map[int]map[*ConsoleSubscription]struct{})}
	owner, other, admin := hub.subscribe(1, false), hub.subscribe(2, false), hub.subscribe(3, true)
	require.NotNil(t, owner)
	require.NotNil(t, other)
	require.NotNil(t, admin)
	defer other.Close()
	defer admin.Close()

	hub.deliver(consoleChange{UserID: 1, Topic: ConsoleBalance})
	hub.deliver(consoleChange{UserID: 1, Topic: ConsoleBalance})
	hub.deliver(consoleChange{UserID: 1, Topic: ConsoleKeys})
	hub.deliver(consoleChange{UserID: 1, Topic: "unknown"})
	hub.deliver(consoleChange{Topic: ConsoleTickets})
	hub.deliver(consoleChange{Topic: ConsolePackets})
	hub.deliver(consoleChange{Topic: ConsoleMessages})
	assert.ElementsMatch(t, []ConsoleTopic{ConsoleBalance, ConsoleKeys, ConsolePackets}, owner.Take())
	assert.ElementsMatch(t, []ConsoleTopic{ConsoleTickets, ConsolePackets}, admin.Take())
	assert.Equal(t, []ConsoleTopic{ConsolePackets}, other.Take())
	owner.Close()
	hub.deliver(consoleChange{UserID: 1, Topic: ConsoleKeys})
	hub.deliver(consoleChange{Topic: ConsoleResync})
	assert.Empty(t, owner.Take())
	assert.Equal(t, []ConsoleTopic{ConsoleResync}, other.Take())
}

func TestConsoleEventsDoNotSubscribeAnonymousOrOverLimit(t *testing.T) {
	hub := consoleHub{users: make(map[int]map[*ConsoleSubscription]struct{})}
	require.Nil(t, hub.subscribe(0, false))
	var connections []*ConsoleSubscription
	for i := 0; i < 12; i++ {
		sub := hub.subscribe(1, false)
		require.NotNil(t, sub)
		connections = append(connections, sub)
	}
	assert.Nil(t, hub.subscribe(1, false))
	connections[0].Close()
	assert.NotNil(t, hub.subscribe(1, false))
	assert.NotNil(t, hub.subscribe(2, false))
}
