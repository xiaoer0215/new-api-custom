package model

import (
	"errors"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type ChannelQualityConfig struct {
	ID              int      `json:"-" gorm:"primaryKey"`
	Enabled         bool     `json:"enabled"`
	GroupName       string   `json:"group" gorm:"size:64"`
	Groups          []string `json:"groups" gorm:"serializer:json;type:text"`
	BlockGroups     []string `json:"block_groups" gorm:"serializer:json;type:text"`
	Models          []string `json:"models" gorm:"serializer:json;type:text"`
	PublishedGroups []string `json:"-" gorm:"serializer:json;type:text"`

	Hours    float64 `json:"hours"`
	Prompt   string  `json:"prompt" gorm:"type:text"`
	Revision string  `json:"-" gorm:"size:40"`
}

type ChannelQualityTask struct {
	ID         int    `json:"id" gorm:"primaryKey"`
	ChannelID  int    `json:"channel_id" gorm:"uniqueIndex:idx_quality_pair"`
	Model      string `json:"model" gorm:"size:255;uniqueIndex:idx_quality_pair"`
	NextDue    int64  `json:"next_due" gorm:"index"`
	Lease      int64  `json:"lease"`
	Revision   string `json:"-" gorm:"size:40"`
	Blocked    bool   `json:"blocked"`
	LastStatus string `json:"last_status" gorm:"size:32"`
}
type QualityCriterion struct {
	Grade       string `json:"grade"`
	Evidence    string `json:"evidence"`
	Readability string `json:"readability,omitempty"`
}
type ChannelQualityRun struct {
	Candy         *QualityCandyResult         `json:"candy,omitempty" gorm:"serializer:json;type:text"`
	FailureReason string                      `json:"failure_reason,omitempty" gorm:"size:64"`
	DurationMS    int64                       `json:"duration_ms,omitempty"`
	Revision      string                      `json:"-" gorm:"size:40;index"`
	ID            int                         `json:"id" gorm:"primaryKey"`
	ChannelID     int                         `json:"channel_id" gorm:"index"`
	Model         string                      `json:"model" gorm:"size:255"`
	Recorded      int64                       `json:"recorded" gorm:"index"`
	Status        string                      `json:"status" gorm:"size:32"`
	Criteria      map[string]QualityCriterion `json:"criteria" gorm:"serializer:json;type:text"`
	SVG           string                      `json:"svg,omitempty" gorm:"type:text"`
}

type QualityCandyResult struct {
	Status string `json:"status"`
	Answer string `json:"answer,omitempty"`
}

// QualityDispatchScores returns the latest recent, fully reviewed quality score
// for each channel/model pair configured for automatic quality tests.
func QualityDispatchScores() (map[string]float64, error) {
	scores := map[string]float64{}
	cfg, err := QualityConfig()
	if err != nil || !cfg.Enabled {
		return scores, err
	}
	var abilities []Ability
	if err = DB.Where("enabled = ? AND "+commonGroupCol+" IN ? AND model IN ?", true, cfg.TargetGroups(), cfg.Models).Find(&abilities).Error; err != nil {
		return nil, err
	}
	eligibleGroups := map[string]bool{}
	for _, ability := range abilities {
		eligibleGroups[qualityDispatchKey(ability.ChannelId, ability.Model, ability.Group)] = true
	}
	var runs []ChannelQualityRun
	cutoff := time.Now().Add(-48 * time.Hour).Unix()
	if err = DB.Where("recorded > ? AND revision = ?", cutoff, cfg.Revision).Order("recorded DESC, id DESC").Find(&runs).Error; err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	for _, run := range runs {
		groups := make([]string, 0, len(cfg.TargetGroups()))
		for _, group := range cfg.TargetGroups() {
			key := qualityDispatchKey(run.ChannelID, run.Model, group)
			if eligibleGroups[key] && !seen[key] {
				groups = append(groups, group)
				seen[key] = true
			}
		}
		if len(groups) == 0 || (run.Status != "pass" && run.Status != "degraded") || run.Candy == nil || run.Candy.Status != "pass" || len(run.Criteria) != 4 {
			continue
		}
		score := 0.0
		valid := true
		for _, name := range []string{"wheels", "pedals", "profile", "pouch"} {
			switch run.Criteria[name].Grade {
			case "pass":
				score++
			case "marginal":
				score += .5
			case "fail":
			default:
				valid = false
			}
		}
		if valid {
			for _, group := range groups {
				scores[qualityDispatchKey(run.ChannelID, run.Model, group)] = score / 4
			}
		}
	}
	return scores, nil
}

func qualityDispatchKey(channelID int, modelName, group string) string {
	return channelModelKey(channelID, channelModelDispatchKey(modelName)) + "\x00" + group
}

func (c ChannelQualityConfig) TargetGroups() []string {
	if len(c.Groups) == 0 && c.GroupName != "" {
		return []string{c.GroupName}
	}
	return c.Groups
}

func (c ChannelQualityConfig) MatchesGroup(ch *Channel) bool {
	for _, g := range ch.GetGroups() {
		if slices.Contains(c.TargetGroups(), g) {
			return true
		}
	}
	return false
}

// A failed task must remain eligible for the probe that can restore routing.
func (c ChannelQualityConfig) CanProbe(ch *Channel, task ChannelQualityTask) bool {
	for _, g := range ch.GetGroups() {
		if slices.Contains(c.TargetGroups(), g) && (task.Blocked || !IsQualityBlocked(ch.Id, g)) {
			return true
		}
	}
	return false
}

func QualityConfig() (ChannelQualityConfig, error) {
	var c ChannelQualityConfig
	err := DB.Where("id = ?", 1).Find(&c).Error
	if c.ID == 0 {
		c.Hours = 6
		c.Models = []string{}
	}
	c.Groups = c.TargetGroups()
	return c, err
}
func SaveQualityConfig(c ChannelQualityConfig) error {
	c.Groups = c.TargetGroups()
	c.GroupName = ""
	if len(c.Groups) > 0 {
		c.GroupName = c.Groups[0]
	}
	c.ID = 1
	c.Revision = common.GetUUID()
	eligible, err := newQualityTargets(c)
	if err != nil {
		return err
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		// The display settings are managed independently. Keep an explicit
		// empty selection distinct from automatic publication (nil).
		var previous ChannelQualityConfig
		if err := lockForUpdate(tx).Select("published_groups").Where("id = ?", c.ID).Find(&previous).Error; err != nil {
			return err
		}
		c.PublishedGroups = slices.DeleteFunc(previous.PublishedGroups, func(group string) bool {
			return !slices.Contains(c.Groups, group)
		})
		if err := tx.Save(&c).Error; err != nil {
			return err
		}
		return syncQualityTasks(tx, c, true, eligible)
	})
	if err == nil {
		common.NotifyGroupQuality()
	}
	return err
}

// Enabled abilities are the authoritative list of published channel/model pairs.
type qualityPair struct {
	id   int
	name string
}

func newQualityTargets(c ChannelQualityConfig) (map[qualityPair]bool, error) {
	pairs := map[qualityPair]bool{}
	if !c.Enabled {
		return pairs, nil
	}
	abilities, err := QualityAbilities("")
	if err != nil {
		return nil, err
	}
	for _, a := range abilities {
		if slices.Contains(c.TargetGroups(), a.Group) && slices.Contains(c.Models, a.Model) && !IsQualityBlocked(a.ChannelId, a.Group) {
			pairs[qualityPair{a.ChannelId, a.Model}] = true
		}
	}
	return pairs, nil
}

func syncQualityTasks(tx *gorm.DB, c ChannelQualityConfig, reset bool, eligible map[qualityPair]bool) error {
	var current []ChannelQualityTask
	if err := tx.Find(&current).Error; err != nil {
		return err
	}
	wanted := map[qualityPair]bool{}
	if c.Enabled {
		var abilities []Ability
		if err := tx.Where(map[string]any{"group": c.TargetGroups(), "enabled": true}).Where("model IN ?", c.Models).Find(&abilities).Error; err != nil {
			return err
		}
		for _, a := range abilities {
			wanted[qualityPair{a.ChannelId, a.Model}] = true
		}
	}
	for _, task := range current {
		p := qualityPair{task.ChannelID, task.Model}
		if !wanted[p] {
			if err := tx.Delete(&task).Error; err != nil {
				return err
			}
			continue
		}
		delete(wanted, p)
		if reset {
			if err := tx.Model(&task).Updates(map[string]any{"revision": c.Revision, "lease": 0, "next_due": 0}).Error; err != nil {
				return err
			}
		}
	}
	for p := range wanted {
		if !eligible[p] {
			continue
		}
		task := ChannelQualityTask{ChannelID: p.id, Model: p.name, Revision: c.Revision}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&task).Error; err != nil {
			return err
		}
	}
	return nil
}
func DiscoverQualityTasks() error {
	snapshot, err := QualityConfig()
	if err != nil || !snapshot.Enabled {
		return err
	}
	eligible, err := newQualityTargets(snapshot)
	if err != nil {
		return err
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		var c ChannelQualityConfig
		if err := lockForUpdate(tx).Where("id = ?", 1).Find(&c).Error; err != nil {
			return err
		}
		if !c.Enabled || c.Revision != snapshot.Revision {
			return nil
		}
		return syncQualityTasks(tx, c, false, eligible)
	})
}

var qualityBlocks atomic.Pointer[map[int][]string]
var qualityDispatchScores atomic.Pointer[map[string]float64]
var qualityBlockRefresh sync.Mutex
var qualityScoreRefresh sync.Mutex

func RefreshQualityBlocks() error {
	qualityBlockRefresh.Lock()
	defer qualityBlockRefresh.Unlock()
	cfg, err := QualityConfig()
	if err != nil {
		return err
	}
	blocks := map[int][]string{}
	if cfg.Enabled && len(cfg.BlockGroups) > 0 {
		degraded := DB.Model(&ChannelQualityTask{}).Select("channel_id").Where("blocked = ? AND revision = ?", true, cfg.Revision)
		var routes []Ability
		err = DB.Model(&Ability{}).Distinct("channel_id", commonGroupCol).
			Where("channel_id IN (?)", degraded).
			Where(map[string]any{"enabled": true, "group": cfg.BlockGroups}).
			Order(commonGroupCol).Find(&routes).Error
		if err != nil {
			return err
		}
		for _, route := range routes {
			blocks[route.ChannelId] = append(blocks[route.ChannelId], route.Group)
		}
	}
	qualityBlocks.Store(&blocks)
	return nil
}

func RefreshQualityDispatchScores() error {
	qualityScoreRefresh.Lock()
	defer qualityScoreRefresh.Unlock()
	scores, err := QualityDispatchScores()
	if err != nil {
		return err
	}
	qualityDispatchScores.Store(&scores)
	return nil
}

func QualityDispatchScoresSnapshot() map[string]float64 {
	scores := qualityDispatchScores.Load()
	if scores == nil {
		return nil
	}
	return *scores
}

// Reserve at most one due model per channel, including leases held by other workers.
func ClaimQualityTasks(active []int, slots int) (ChannelQualityConfig, []ChannelQualityTask, error) {
	var cfg ChannelQualityConfig
	var tasks []ChannelQualityTask
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where("id = ?", 1).Find(&cfg).Error; err != nil || !cfg.Enabled {
			return err
		}
		now := time.Now().Unix()
		leased := tx.Model(&ChannelQualityTask{}).Select("channel_id").Where("lease > ?", now)
		for len(tasks) < slots {
			query := tx.Where("revision = ? AND next_due <= ? AND channel_id NOT IN (?)", cfg.Revision, now, leased)
			if len(active) > 0 {
				query = query.Where("channel_id NOT IN ?", active)
			}
			var task ChannelQualityTask
			row := query.Order("next_due, id").Limit(1).Find(&task)
			if row.Error != nil || row.RowsAffected == 0 {
				return row.Error
			}
			task.Lease = now + 360
			if err := tx.Model(&task).Update("lease", task.Lease).Error; err != nil {
				return err
			}
			tasks = append(tasks, task)
		}
		return nil
	})
	return cfg, tasks, err
}
func QualityBlockedGroups(id int) []string {
	blocks := qualityBlocks.Load()
	if blocks == nil {
		return nil
	}
	return (*blocks)[id]
}

func IsQualityBlocked(id int, group string) bool {
	return slices.Contains(QualityBlockedGroups(id), group)
}
func QualityEligible(ch *Channel, name string) bool {
	return qualityChannelAvailable(ch) && !IsChannelMonitorModelCircuitOpen(ch.Id, name) && slices.Contains(ch.GetModels(), name)
}

func qualityChannelAvailable(ch *Channel) bool {
	if ch == nil || ch.Status != common.ChannelStatusEnabled || ch.IsMonitorManuallyBlocked() {
		return false
	}
	_, rateLimited := ch.GetMonitorTempBlockInfo()
	_, fused := GetChannelManualFuseState(ch.Id)
	return !rateLimited && !fused && !IsChannelMonitorBalanceBlocked(ch.Id) && GetChannelEffectivePriority(ch.Id, ch.GetPriority()) >= 0
}

// QualityAbilities lists live routes eligible for testing.
func QualityAbilities(name string) ([]Ability, error) {
	var abilities []Ability
	query := DB.Where("enabled = ?", true)
	if name != "" {
		query = query.Where("model = ?", name)
	}
	if err := query.Order("channel_id").Find(&abilities).Error; err != nil {
		return nil, err
	}
	var channels []Channel
	if err := DB.Select("id", "status", "models", "priority", "other_info").Where("status = ?", common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
		return nil, err
	}
	available := map[int]bool{}
	for i := range channels {
		ch := &channels[i]
		available[ch.Id] = qualityChannelAvailable(ch)
	}
	return slices.DeleteFunc(abilities, func(a Ability) bool {
		return strings.TrimSpace(a.Model) == "" || !available[a.ChannelId] || IsChannelMonitorModelCircuitOpen(a.ChannelId, a.Model)
	}), nil
}

func FinishQualityTask(task ChannelQualityTask, run *ChannelQualityRun, next int64) error {
	inserted := false
	err := DB.Transaction(func(tx *gorm.DB) error {
		changes := map[string]any{"lease": 0, "next_due": next}
		if run != nil {
			changes["last_status"] = run.Status
			switch run.Status {
			case "pass":
				changes["blocked"] = false
			case "degraded":
				changes["blocked"] = true
			}
		}
		r := tx.Model(&ChannelQualityTask{}).Where("id = ? AND revision = ? AND lease = ?", task.ID, task.Revision, task.Lease).Updates(changes)
		if r.Error != nil || r.RowsAffected == 0 {
			return r.Error
		}
		if run == nil {
			return nil
		}
		run.ChannelID = task.ChannelID
		run.Model = task.Model
		run.Recorded = time.Now().Unix()
		run.Revision = task.Revision
		inserted = true
		return tx.Create(run).Error
	})
	if err == nil && inserted {
		notifyPublishedQualityRun(run)
	}
	return err
}

var (
	ErrQualityUnavailable = errors.New("quality test unavailable")
	ErrQualityDisabled    = errors.New("quality tests are disabled")
	ErrQualityRunning     = errors.New("quality test already running")
	ErrQualityNoTask      = errors.New("no configured quality task for this channel")
)

func QueueQualityChannel(id int) error {
	c, err := QualityConfig()
	if err != nil {
		return err
	}
	if !c.Enabled {
		return ErrQualityDisabled
	}
	var tasks []ChannelQualityTask
	if err = DB.Where("channel_id = ? AND revision = ?", id, c.Revision).Find(&tasks).Error; err != nil {
		return err
	}
	if len(tasks) == 0 {
		return ErrQualityNoTask
	}
	ch, err := GetChannelById(id, false)
	if err != nil {
		return err
	}
	var ids []int
	now := time.Now().Unix()
	running := false
	for _, task := range tasks {
		if !c.CanProbe(ch, task) || !QualityEligible(ch, task.Model) {
			continue
		}
		if task.Lease > now {
			running = true
			continue
		}
		ids = append(ids, task.ID)
	}
	if len(ids) == 0 {
		if running {
			return ErrQualityRunning
		}
		return ErrQualityUnavailable
	}
	r := DB.Model(&ChannelQualityTask{}).Where("id IN ? AND revision = ? AND lease <= ?", ids, c.Revision, time.Now().Unix()).Update("next_due", 0)
	return r.Error
}
