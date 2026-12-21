package common

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-redis/redis/v8"
)

// Console events only invalidate cached data. The browser must use the
// existing, permission-checked endpoints to read the actual account data.
type ConsoleTopic string

const (
	ConsoleBalance       ConsoleTopic = "balance"
	ConsoleSubscriptions ConsoleTopic = "subscriptions"
	ConsoleMessages      ConsoleTopic = "messages"
	ConsoleTickets       ConsoleTopic = "tickets"
	ConsoleTicketUnread  ConsoleTopic = "ticket-unread"
	ConsolePackets       ConsoleTopic = "packets"
	ConsoleCompensation  ConsoleTopic = "compensation"
	ConsoleKeys          ConsoleTopic = "keys"
	ConsoleAppearance    ConsoleTopic = "appearance"
	ConsoleGroupQuality  ConsoleTopic = "group-quality"
	ConsoleResync        ConsoleTopic = "resync"
)

type consoleChange struct {
	UserID int          `json:"user_id"`
	Topic  ConsoleTopic `json:"topic"`
	Origin string       `json:"origin"`
}

// A slow connection can have at most one pending notification per topic.
type ConsoleSubscription struct {
	hub    *consoleHub
	userID int
	admin  bool
	ready  chan struct{}
	dirty  map[ConsoleTopic]struct{}
}

type consoleHub struct {
	sync.Mutex
	users map[int]map[*ConsoleSubscription]struct{}
}

var consoleEvents = consoleHub{users: make(map[int]map[*ConsoleSubscription]struct{})}
var consoleEventContext, cancelConsoleEvents = context.WithCancel(context.Background())

func StopConsoleEvents() {
	cancelConsoleEvents()
}

func (hub *consoleHub) subscribe(userID int, admin bool) *ConsoleSubscription {
	hub.Lock()
	defer hub.Unlock()
	if userID <= 0 || len(hub.users[userID]) >= 12 {
		return nil
	}
	if hub.users[userID] == nil {
		hub.users[userID] = make(map[*ConsoleSubscription]struct{})
	}
	s := &ConsoleSubscription{hub: hub, userID: userID, admin: admin, ready: make(chan struct{}, 1), dirty: make(map[ConsoleTopic]struct{})}
	hub.users[userID][s] = struct{}{}
	return s
}

func SubscribeConsoleEvents(userID int, admin bool) *ConsoleSubscription {
	return consoleEvents.subscribe(userID, admin)
}

func (s *ConsoleSubscription) Ready() <-chan struct{} { return s.ready }
func (s *ConsoleSubscription) Done() <-chan struct{}  { return consoleEventContext.Done() }

func (s *ConsoleSubscription) Take() []ConsoleTopic {
	s.hub.Lock()
	defer s.hub.Unlock()
	topics := make([]ConsoleTopic, 0, len(s.dirty))
	for topic := range s.dirty {
		topics = append(topics, topic)
	}
	clear(s.dirty)
	return topics
}

func (s *ConsoleSubscription) Close() {
	s.hub.Lock()
	defer s.hub.Unlock()
	delete(s.hub.users[s.userID], s)
	if len(s.hub.users[s.userID]) == 0 {
		delete(s.hub.users, s.userID)
	}
}

func (hub *consoleHub) deliver(change consoleChange) {
	switch change.Topic {
	case ConsoleBalance, ConsoleSubscriptions, ConsoleMessages, ConsoleTickets, ConsoleTicketUnread, ConsolePackets, ConsoleCompensation, ConsoleKeys, ConsoleAppearance, ConsoleGroupQuality, ConsoleResync:
	default:
		return
	}
	if change.UserID < 0 {
		return
	}
	hub.Lock()
	defer hub.Unlock()
	notify := func(s *ConsoleSubscription) {
		s.dirty[change.Topic] = struct{}{}
		select {
		case s.ready <- struct{}{}:
		default:
		}
	}
	if change.UserID > 0 {
		for s := range hub.users[change.UserID] {
			notify(s)
		}
		return
	}
	for _, connections := range hub.users {
		for s := range connections {
			switch change.Topic {
			case ConsolePackets, ConsoleAppearance, ConsoleGroupQuality, ConsoleResync:
				notify(s)
			case ConsoleTickets, ConsoleTicketUnread:
				if s.admin {
					notify(s)
				}
			}
		}
	}
}

func NotifyConsoleUser(userID int, topics ...ConsoleTopic) {
	if userID <= 0 {
		return
	}
	for _, topic := range topics {
		publishConsoleChange(consoleChange{UserID: userID, Topic: topic})
	}
}

func NotifyTicketChange(ownerID int) {
	NotifyConsoleUser(ownerID, ConsoleTickets)
	publishConsoleChange(consoleChange{Topic: ConsoleTickets})
}

func NotifyTicketAdminsRead() {
	publishConsoleChange(consoleChange{Topic: ConsoleTicketUnread})
}

// Each node notifies its own browsers once the new appearance is in its
// local options cache. Publishing ahead of option sync can serve stale colors.
func NotifyConsoleAppearance() {
	consoleEvents.deliver(consoleChange{Topic: ConsoleAppearance})
}

func NotifyRedPackets() {
	publishConsoleChange(consoleChange{Topic: ConsolePackets})
}

func NotifyGroupQuality() {
	publishConsoleChange(consoleChange{Topic: ConsoleGroupQuality})
}

const consoleChannel = "new-api:console:changes:v1"

var consoleOrigin = GetUUID()
var consoleOutbound = make(chan consoleChange, 1024)
var consoleRedisStarted atomic.Bool

func publishConsoleChange(change consoleChange) {
	consoleEvents.deliver(change)
	if !consoleRedisStarted.Load() {
		return
	}
	change.Origin = consoleOrigin
	select {
	case consoleOutbound <- change:
	default:
		SysError("console notification queue is full")
	}
}

// Start once, before serving requests. Redis is optional for single-node sites.
// Never wait for a network round trip on a payment or request settlement.
func StartConsoleEvents() {
	if !RedisEnabled || RDB == nil || !consoleRedisStarted.CompareAndSwap(false, true) {
		return
	}
	go func() {
		for {
			select {
			case <-consoleEventContext.Done():
				return
			case event := <-consoleOutbound:
				payload, err := Marshal(event)
				if err == nil {
					ctx, cancel := context.WithTimeout(consoleEventContext, 2*time.Second)
					err = RDB.Publish(ctx, consoleChannel, payload).Err()
					cancel()
				}
				if err != nil {
					SysError("console notification publish failed: " + err.Error())
				}
			}
		}
	}()
	go func() {
		sub := RDB.Subscribe(consoleEventContext, consoleChannel)
		defer sub.Close()
		events := sub.ChannelWithSubscriptions(consoleEventContext, 256)
		connected := false
		for {
			select {
			case <-consoleEventContext.Done():
				return
			case event, ok := <-events:
				if !ok {
					return
				}
				switch msg := event.(type) {
				case *redis.Subscription:
					if connected {
						consoleEvents.deliver(consoleChange{Topic: ConsoleResync})
					}
					connected = true
				case *redis.Message:
					var change consoleChange
					if UnmarshalJsonStr(msg.Payload, &change) == nil && change.Origin != consoleOrigin {
						consoleEvents.deliver(change)
					}
				}
			}
		}
	}()
}
