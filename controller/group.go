package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
)

func GetGroups(c *gin.Context) {
	groupNames := make([]string, 0)
	for groupName := range ratio_setting.GetGroupRatioCopy() {
		groupNames = append(groupNames, groupName)
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    groupNames,
	})
}

func GetSelectableGroups(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    service.GetSelectableGroups(""),
	})
}

func GetUserGroups(c *gin.Context) {
	usableGroups := make(map[string]map[string]any)
	userGroup := ""
	// /api/user/groups is public, so anonymous requests have no user id and use the public groups
	userId := c.GetInt("id")
	if userId > 0 {
		userGroup, _ = model.GetUserGroup(userId, false)
	}
	userUsableGroups := service.GetUserVisibleGroups(userGroup)
	displayNames := setting.GetUserGroupDisplayNamesCopy()
	for groupName, _ := range ratio_setting.GetGroupRatioCopy() {
		// UserUsableGroups contains the groups that the user can use
		if desc, ok := userUsableGroups[groupName]; ok {
			display := displayNames[groupName]
			englishName := display.EN
			if englishName == "" {
				englishName = groupName
			}
			usableGroups[groupName] = map[string]interface{}{
				"ratio":                  service.GetUserGroupRatio(userGroup, groupName),
				"desc":                   desc,
				"models":                 service.GetGroupsEnabledModels([]string{groupName}),
				"display_name":           englishName,
				"display_name_localized": display,
			}
		}
	}
	if _, ok := userUsableGroups["auto"]; ok {
		usableGroups["auto"] = map[string]interface{}{
			"ratio":                  "自动",
			"desc":                   setting.GetUsableGroupDescription("auto"),
			"models":                 service.GetGroupsEnabledModels(service.GetUserAutoGroup(userGroup)),
			"display_name":           "Auto",
			"display_name_localized": map[string]string{"en": "Auto", "zh_tw": "自動"},
		}
	}
	if userId > 0 {
		grants, err := model.ActiveGroupCompensations(userId)
		if err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"success": false, "message": "Unable to load compensation benefits"})
			return
		}
		for _, grant := range grants {
			if grant.SystemGroup != "" && grant.TargetGroup != grant.SystemGroup {
				if _, exists := usableGroups[grant.TargetGroup]; !exists {
					base, ok := usableGroups[grant.SystemGroup]
					if !ok {
						continue
					}
					copy := map[string]any{}
					for key, value := range base {
						copy[key] = value
					}
					usableGroups[grant.TargetGroup] = copy
				}
			}
			if group, ok := usableGroups[grant.TargetGroup]; ok {
				group["ratio"] = grant.Ratio
				group["compensation_expires_at"] = grant.ExpiresAt
				group["compensation_reason"] = grant.Reason
				group["compensation_route"] = grant.SystemGroup
			}
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    usableGroups,
	})
}
