package controller

import (
	"net/http"
	"sort"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

func GetDispatchSettings(c *gin.Context) {
	var channels []struct {
		ID    int    `json:"id"`
		Name  string `json:"name"`
		Group string `json:"group"`
	}
	if err := model.DB.WithContext(c.Request.Context()).Model(&model.Channel{}).Select([]string{"id", "name", "group"}).Order("id").Find(&channels).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	all := ratio_setting.GetGroupRatioCopy()
	for _, ch := range channels {
		for _, name := range strings.Split(ch.Group, ",") {
			if g := strings.TrimSpace(name); g != "" {
				all[g] = 1
			}
		}
	}
	groups := make([]string, 0, len(all))
	for name := range all {
		groups = append(groups, name)
	}
	sort.Strings(groups)
	common.ApiSuccess(c, gin.H{"policy": operation_setting.GetDispatchPolicy(), "channels": channels, "groups": groups})
}

var dispatchUpdateMu sync.Mutex

func SaveDispatchSettings(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<20)
	raw, err := c.GetRawData()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	p, err := operation_setting.ParseDispatchPolicy(string(raw))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var required struct {
		Enabled  *bool                                      `json:"enabled"`
		Channels map[string]operation_setting.DispatchLimit `json:"channels"`
		Pools    map[string]operation_setting.DispatchLimit `json:"pools"`
	}
	if common.Unmarshal(raw, &required) != nil || required.Enabled == nil || required.Channels == nil || required.Pools == nil {
		common.ApiErrorMsg(c, "Incomplete dispatch settings")
		return
	}
	data, err := common.Marshal(p)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	dispatchUpdateMu.Lock()
	defer dispatchUpdateMu.Unlock()
	if err = model.UpdateOptionsBulk(map[string]string{operation_setting.DispatchPolicyKey: string(data)}); err != nil {
		common.ApiError(c, err)
		return
	}
	if err = model.RefreshDispatchPrices(c.Request.Context(), operation_setting.GetDispatchPolicy()); err != nil {
		common.SysError("dispatch policy saved, price state refresh failed: " + err.Error())
	}
	common.ApiSuccess(c, operation_setting.GetDispatchPolicy())
}

func GetDispatchStatus(c *gin.Context) {
	p := operation_setting.GetDispatchPolicy()
	rejections, traces := model.DispatchEvents(strings.TrimSpace(c.Query("request_id")))
	common.ApiSuccess(c, gin.H{"rejections": rejections, "traces": traces, "rates": model.DispatchPriceSnapshot(p), "capacity": model.DispatchCapacitySnapshot(p)})
}
