package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetAffiliateCampaigns(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	affiliateCampaignReport(c, c.GetInt("id"))
}

func AdminGetAffiliateCampaigns(c *gin.Context) {
	userID, err := strconv.Atoi(c.Param("id"))
	if err != nil || userID < 1 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	affiliateCampaignReport(c, userID)
}

func affiliateCampaignReport(c *gin.Context, userID int) {
	report, err := model.GetAffiliateCampaignReport(userID)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, report)
}

func SaveAffiliateCampaign(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	var req struct {
		ID      int    `json:"id"`
		Name    string `json:"name"`
		Source  string `json:"source"`
		Enabled *bool  `json:"enabled"`
	}
	if err := common.DecodeJson(http.MaxBytesReader(c.Writer, c.Request.Body, 4096), &req); err != nil || req.Enabled == nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	campaign, err := model.SaveAffiliateCampaign(c.GetInt("id"), req.ID, req.Name, req.Source, *req.Enabled)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, campaign)
}
