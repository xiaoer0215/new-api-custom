package model

import (
	"context"
	"errors"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Only keyed hashes and masked labels are stored; IPs and account addresses are not persisted.
type BotProtectionState struct {
	ID        string `gorm:"primaryKey;size:64" json:"id"`
	Version   int64  `json:"-"`
	Payload   string `gorm:"type:text" json:"-"`
	ExpiresAt int64  `gorm:"index" json:"expires_at"`
}

type botProtectionEvent struct {
	At int64  `json:"at"`
	IP string `json:"ip"`
}
type botProtectionAccount struct {
	Hash  string `json:"hash"`
	Label string `json:"label"`
	At    int64  `json:"at"`
}
type botProtectionHistory struct {
	ChangedIPUntil int64                  `json:"changed_ip_until,omitempty"`
	Events         []botProtectionEvent   `json:"events,omitempty"`
	Accounts       []botProtectionAccount `json:"accounts,omitempty"`
	BlockedUntil   int64                  `json:"blocked_until,omitempty"`
}

type BotProtectionRequest struct {
	Browser, IP, Account, Label, Operation string
	Recovery                               bool
}

type BotProtectionDecision struct {
	Code       string   `json:"code"`
	RetryAfter int64    `json:"retry_after"`
	Accounts   []string `json:"accounts,omitempty"`
}

var botProtectionMutex sync.Mutex
var botProtectionCleanupAt atomic.Int64
var errBotProtectionConflict = errors.New("concurrent bot protection update")

func BotProtectionSigningSecret(ctx context.Context) (string, error) {
	const id = "browser-signing-secret"
	state := BotProtectionState{ID: id, Payload: uuid.NewString() + uuid.NewString()}
	if err := DB.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&state).Error; err != nil {
		return "", err
	}
	if err := DB.WithContext(ctx).Where("id = ?", id).First(&state).Error; err != nil {
		return "", err
	}
	return state.Payload, nil
}

// A transaction and version check share limits across processes and survive restarts.
func TakeBotProtectionAllowance(ctx context.Context, req BotProtectionRequest, config system_setting.BotProtectionConfig, now int64) (BotProtectionDecision, error) {
	if !config.RateLimitEnabled && !(config.RecoveryGuardEnabled && req.Recovery) {
		return BotProtectionDecision{}, nil
	}
	botProtectionMutex.Lock()
	defer botProtectionMutex.Unlock()
	browserID := common.GenerateHMACWithKey([]byte(req.Browser), "browser:"+req.Operation)
	accountID := common.GenerateHMACWithKey([]byte(req.Account), "account:"+req.Operation)
	riskID := common.GenerateHMACWithKey([]byte(req.Browser), "recovery-accounts")
	ids := []string{browserID, accountID}
	if config.RecoveryGuardEnabled && req.Recovery {
		ids = append(ids, riskID)
	}
	sort.Strings(ids)
	var decision BotProtectionDecision
	var err error
	for attempt := 0; attempt < 6; attempt++ {
		decision = BotProtectionDecision{}
		err = DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			states := make(map[string]BotProtectionState, len(ids))
			histories := make(map[string]*botProtectionHistory, len(ids))
			for _, id := range ids {
				state := BotProtectionState{ID: id, Payload: "{}", ExpiresAt: now + 8*24*3600}
				if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&state).Error; err != nil {
					return err
				}
				if err := lockForUpdate(tx).Where("id = ?", id).First(&state).Error; err != nil {
					return err
				}
				history := &botProtectionHistory{}
				if err := common.UnmarshalJsonStr(state.Payload, history); err != nil {
					return err
				}
				filtered := history.Events[:0]
				for _, event := range history.Events {
					if event.At > now-3600 {
						filtered = append(filtered, event)
					}
				}
				history.Events = filtered
				states[id], histories[id] = state, history
			}
			if config.RecoveryGuardEnabled && req.Recovery {
				history := histories[riskID]
				if history.BlockedUntil > now {
					decision.Code, decision.RetryAfter = "BOT-403", history.BlockedUntil-now
				} else {
					filtered := history.Accounts[:0]
					found := false
					for _, account := range history.Accounts {
						if account.At > now-int64(config.RecoveryWindowHours)*3600 {
							if account.Hash == req.Account {
								account.At = now
								found = true
							}
							filtered = append(filtered, account)
						}
					}
					history.Accounts = filtered
					if !found {
						history.Accounts = append(history.Accounts, botProtectionAccount{Hash: req.Account, Label: req.Label, At: now})
					}
					if len(history.Accounts) > config.RecoveryAccountLimit {
						history.BlockedUntil = now + int64(config.RecoveryBlockHours)*3600
						decision.Code, decision.RetryAfter = "BOT-403", history.BlockedUntil-now
					}
				}
				if decision.Code != "" {
					for _, account := range history.Accounts {
						decision.Accounts = append(decision.Accounts, account.Label)
					}
				}
			}
			if decision.Code == "" && config.RateLimitEnabled {
				browser, target := histories[browserID], histories[accountID]
				interval, limit := config.SameIPIntervalSeconds, config.SameIPHourlyLimit
				for _, event := range browser.Events {
					if event.IP != req.IP {
						browser.ChangedIPUntil = now + 3600
						break
					}
				}
				if browser.ChangedIPUntil > now {
					interval, limit = config.ChangedIPIntervalSeconds, config.ChangedIPHourlyLimit
				}
				for _, history := range []*botProtectionHistory{browser, target} {
					if len(history.Events) == 0 {
						continue
					}
					wait := history.Events[len(history.Events)-1].At + int64(interval) - now
					if len(history.Events) >= limit {
						wait = max(wait, history.Events[len(history.Events)-limit].At+3600-now)
					}
					if wait > 0 {
						decision.Code = "BOT-429"
						decision.RetryAfter = max(decision.RetryAfter, wait)
					}
				}
				if decision.Code == "" {
					browser.Events = append(browser.Events, botProtectionEvent{At: now, IP: req.IP})
					target.Events = append(target.Events, botProtectionEvent{At: now})
				}
			}
			for _, id := range ids {
				state := states[id]
				payload, err := common.Marshal(histories[id])
				if err != nil {
					return err
				}
				result := tx.Model(&BotProtectionState{}).Where("id = ? AND version = ?", id, state.Version).Updates(map[string]any{"payload": string(payload), "version": state.Version + 1, "expires_at": now + 8*24*3600})
				if result.Error != nil {
					return result.Error
				}
				if result.RowsAffected != 1 {
					return errBotProtectionConflict
				}
			}
			return nil
		})
		if err == nil {
			break
		}
		if !errors.Is(err, errBotProtectionConflict) && !strings.Contains(strings.ToLower(err.Error()), "locked") && !strings.Contains(strings.ToLower(err.Error()), "deadlock") {
			return decision, err
		}
		select {
		case <-ctx.Done():
			return decision, ctx.Err()
		case <-time.After(time.Duration(attempt+1) * 5 * time.Millisecond):
		}
	}
	if err == nil && now >= botProtectionCleanupAt.Load() {
		botProtectionCleanupAt.Store(now + 300)
		if cleanupErr := DB.WithContext(ctx).Where("expires_at > ? AND expires_at < ?", 0, now).Delete(&BotProtectionState{}).Error; cleanupErr != nil {
			common.SysError("bot protection cleanup: " + cleanupErr.Error())
		}
	}
	return decision, err
}
