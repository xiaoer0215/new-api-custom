package controller

import (
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
)

type qualityGroupName struct {
	Key  string `json:"key"`
	Name string `json:"name"`
}

func qualityNames(c *gin.Context, groups []string) []qualityGroupName {
	aliases := setting.GetUserGroupDisplayNamesCopy()
	zh := strings.HasPrefix(i18n.StatedLang(c), "zh")
	names := make([]qualityGroupName, 0, len(groups))
	for _, key := range groups {
		alias := aliases[key]
		name := alias.EN
		if zh && alias.ZHTW != "" {
			name = alias.ZHTW
		}
		if name == "" {
			name = key
		}
		names = append(names, qualityGroupName{Key: key, Name: name})
	}
	return names
}

func qualityUnavailable(c *gin.Context, err error) {
	common.SysError("group quality unavailable: " + err.Error())
	common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Service unavailable"))
}

func visibleQualityGroups(c *gin.Context) ([]string, error) {
	userID := c.GetInt("id")
	if userID <= 0 {
		return nil, nil
	}
	published, err := model.PublishedQualityGroups()
	if err != nil || len(published) == 0 {
		return nil, err
	}
	group, err := model.GetUserGroup(userID, true)
	if err != nil || group == "" {
		return nil, err
	}
	// The shared selector trims whitespace. Do not authorize a different
	// plan key through that normalization.
	visible := service.FilterSelectableGroups(group, published)
	return slices.DeleteFunc(visible, func(key string) bool { return !slices.Contains(published, key) }), nil
}

type qualityGrade struct {
	Grade string `json:"grade"`
}

type qualityCandyStatus struct {
	Status string `json:"status"`
}

type publicQualityRun struct {
	ChannelKey    string                  `json:"channel_key"`
	ChannelNumber int                     `json:"channel_number"`
	ChannelModels int                     `json:"channel_models"`
	ID            int                     `json:"id"`
	Recorded      int64                   `json:"recorded"`
	Status        string                  `json:"status"`
	HasSVG        bool                    `json:"has_svg"`
	Criteria      map[string]qualityGrade `json:"criteria,omitempty"`
	Candy         *qualityCandyStatus     `json:"candy,omitempty"`
}

// Allowlist scores instead of copying a review, which may contain arbitrary
// upstream text, model identifiers, answers, or diagnostic information.
func publishedQualityResult(row model.GroupQualityRun) publicQualityRun {
	result := publicQualityRun{ID: row.ID, Recorded: row.Recorded, Status: row.Status, HasSVG: row.HasSVG}
	for _, key := range []string{"wheels", "pedals", "profile", "pouch"} {
		grade := row.Criteria[key].Grade
		switch grade {
		case "pass", "marginal", "fail":
			if result.Criteria == nil {
				result.Criteria = make(map[string]qualityGrade, 4)
			}
			result.Criteria[key] = qualityGrade{Grade: grade}
		}
	}
	if row.Candy != nil {
		switch row.Candy.Status {
		case "pass", "fail", "missing", "invalid":
			result.Candy = &qualityCandyStatus{Status: row.Candy.Status}
		}
	}
	return result
}

func GetGroupQuality(c *gin.Context) {
	keys, err := visibleQualityGroups(c)
	if err != nil {
		qualityUnavailable(c, err)
		return
	}
	now := time.Now().Unix()
	rows, err := model.RecentGroupQuality(keys, now, 0, false)
	if err != nil {
		qualityUnavailable(c, err)
		return
	}
	type channelSummary struct {
		key    string
		number int
		models map[string]bool
	}
	type groupResult struct {
		qualityGroupName
		Models   int                `json:"models"`
		Runs     []publicQualityRun `json:"runs"`
		models   map[string]bool
		channels map[int]*channelSummary
	}
	groups := make([]*groupResult, 0, len(keys))
	byKey := make(map[string]*groupResult, len(keys))
	for _, name := range qualityNames(c, keys) {
		group := &groupResult{qualityGroupName: name, models: make(map[string]bool), channels: make(map[int]*channelSummary)}
		groups = append(groups, group)
		byKey[name.Key] = group
	}
	for _, row := range rows {
		group := byKey[row.AssignedGroup]
		group.models[row.Model] = true
		channel := group.channels[row.ChannelID]
		if channel == nil {
			channel = &channelSummary{models: make(map[string]bool)}
			group.channels[row.ChannelID] = channel
		}
		channel.models[row.Model] = true
	}
	// Ordinals describe the current window. A group-scoped pseudonym lets
	// the client keep its selection when the visible set changes.
	key := []byte("group-quality-channel-v1:" + common.CryptoSecret)
	for _, group := range groups {
		group.Models = len(group.models)
		for i, id := range slices.Sorted(maps.Keys(group.channels)) {
			channel := group.channels[id]
			channel.number = i + 1
			channel.key = common.GenerateHMACWithKey(key, group.Key+"\x00"+strconv.Itoa(id))
		}
	}
	for _, row := range rows {
		group := byKey[row.AssignedGroup]
		channel := group.channels[row.ChannelID]
		run := publishedQualityResult(row)
		run.ChannelKey = channel.key
		run.ChannelNumber = channel.number
		run.ChannelModels = len(channel.models)
		group.Runs = append(group.Runs, run)
	}
	groups = slices.DeleteFunc(groups, func(group *groupResult) bool { return len(group.Runs) == 0 })
	common.ApiSuccess(c, gin.H{"groups": groups, "now": now})
}

func GetGroupQualitySVG(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	key := c.Query("group")
	if err == nil && id > 0 && key != "" {
		keys, err := visibleQualityGroups(c)
		if err != nil {
			qualityUnavailable(c, err)
			return
		}
		if slices.Contains(keys, key) {
			rows, err := model.RecentGroupQuality([]string{key}, time.Now().Unix(), id, true)
			if err != nil {
				qualityUnavailable(c, err)
				return
			}
			if len(rows) == 1 {
				if svg := publicQualitySVG(rows[0].SVG); svg != "" {
					common.ApiSuccess(c, gin.H{"svg": svg})
					return
				}
			}
		}
	}
	common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Not found"))
}
