package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetOperationsAutomation(c *gin.Context) {
	tx:=model.DB.WithContext(c.Request.Context())
	var rules []model.AutomationRule
	var history []model.AutomationExecution
	var channels []struct{
		ID int `json:"id"`
		Name string `json:"name"`
		Status int `json:"status"`
	}
	if err:=tx.Order("priority DESC,id ASC").Find(&rules).Error;err!=nil{common.ApiError(c,err);return}
	if err:=tx.Order("id DESC").Limit(100).Find(&history).Error;err!=nil{common.ApiError(c,err);return}
	if err:=tx.Model(&model.Channel{}).Select("id","name","status").Order("status ASC,id ASC").Find(&channels).Error;err!=nil{common.ApiError(c,err);return}
	common.ApiSuccess(c,gin.H{"rules":rules,"history":history,"channels":channels})
}

func SaveOperationsAutomation(c *gin.Context) {
	// Omitted mode always starts as a simulation.
	rule:=model.AutomationRule{DryRun:true,AutoRecover:true}
	if err:=common.DecodeJson(c.Request.Body,&rule);err!=nil{
		common.ApiErrorStatus(c,http.StatusBadRequest,common.NewMessage("Invalid parameters"))
		return
	}
	if err:=model.SaveAutomationRule(c.Request.Context(),rule,c.GetInt("id"));err!=nil{
		common.ApiError(c,err)
		return
	}
	common.ApiSuccess(c,nil)
}

func ReleaseOperationsAutomation(c *gin.Context){
	id,err:=strconv.Atoi(c.Param("id"))
	if err!=nil || id<=0 {common.ApiErrorStatus(c,http.StatusBadRequest,common.NewMessage("Invalid parameters"));return}
	if err=model.ReleaseAutomationRule(c.Request.Context(),id,c.GetInt("id"));err!=nil{common.ApiError(c,err);return}
	common.ApiSuccess(c,nil)
}
