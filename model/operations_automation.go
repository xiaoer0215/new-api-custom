package model

import (
	"context"
	"errors"
	"strings"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// Each rule owns its restriction. Neither applying nor releasing an action
// writes the channel's manual status, priority, or circuit-breaker state.
type AutomationRule struct {
	ID int `json:"id" gorm:"primaryKey"`
	Name string `json:"name" gorm:"size:100"`
	ChannelID int `json:"channel_id" gorm:"index"`
	Metric string `json:"metric" gorm:"size:24"`
	Threshold float64 `json:"threshold"`
	WindowMinutes int `json:"window_minutes"`
	MinSamples int `json:"min_samples"`
	Action string `json:"action" gorm:"size:24"`
	Priority int `json:"priority"`
	CooldownMinutes int `json:"cooldown_minutes"`
	Enabled bool `json:"enabled"`
	DryRun bool `json:"dry_run"`
	AutoRecover bool `json:"auto_recover"`
	Active bool `json:"active"`
	Suppressed bool `json:"suppressed"`
	NextAt int64 `json:"next_at"`
	Revision int64 `json:"revision"`
}

type AutomationExecution struct {
	ID int64 `json:"id" gorm:"primaryKey"`
	RuleID int `json:"rule_id" gorm:"index"`
	ChannelID int `json:"channel_id"`
	Name string `json:"name" gorm:"size:100"`
	Metric string `json:"metric" gorm:"size:24"`
	Threshold float64 `json:"threshold"`
	Reading float64 `json:"reading"`
	Samples int64 `json:"samples"`
	Action string `json:"action" gorm:"size:24"`
	Event string `json:"event" gorm:"size:24"`
	DryRun bool `json:"dry_run"`
	OperatorID int `json:"operator_id,omitempty"`
	CreatedAt int64 `json:"created_at"`
	Notify *bool `json:"notify_pending,omitempty" gorm:"index"`
}

type automationControls struct { block, pause, reduce bool }
var automationControlSnapshot atomic.Pointer[map[int]automationControls]

func RefreshAutomationControls(ctx context.Context) error {
	var active []AutomationRule
	if err:=DB.WithContext(ctx).Where("enabled = ? AND active = ? AND dry_run = ?",true,true,false).Order("priority DESC, id ASC").Find(&active).Error;err!=nil{return err}
	current:=make(map[int]automationControls)
	for _,rule:=range active{
		v:=current[rule.ChannelID]
		switch rule.Action {
		case "block": v.block=true
		case "pause": v.pause=true
		case "reduce": v.reduce=true
		}
		current[rule.ChannelID]=v
	}
	automationControlSnapshot.Store(&current)
	return nil
}

func AutomationRejection(channelID int, existingSession bool) string {
	if snapshot:=automationControlSnapshot.Load();snapshot!=nil{
		control:=(*snapshot)[channelID]
		if control.block{return "automation_block"}
		if control.pause && !existingSession{return "automation_pause"}
	}
	return ""
}

func automationWeight(channelID,weight int) int {
	if snapshot:=automationControlSnapshot.Load();snapshot!=nil && (*snapshot)[channelID].reduce && weight>0{
		return max(1,weight/10)
	}
	return weight
}

func (r AutomationRule) record(tx *gorm.DB,event string,operator int,samples int64,reading float64,now int64) error {
	entry:=AutomationExecution{RuleID:r.ID,ChannelID:r.ChannelID,Name:r.Name,Metric:r.Metric,Threshold:r.Threshold,
		Reading:reading,Samples:samples,Action:r.Action,Event:event,DryRun:r.DryRun,OperatorID:operator,CreatedAt:now}
	if r.Action=="notify" && !r.DryRun {
		trigger:=event=="applied"
		entry.Notify=&trigger
	}
	return tx.Create(&entry).Error
}

func SaveAutomationRule(ctx context.Context, rule AutomationRule,operator int) error{
	rule.Name=strings.TrimSpace(rule.Name)
	if rule.ID<0 || rule.ChannelID<=0 || rule.Name=="" || len([]rune(rule.Name))>100 ||
		rule.WindowMinutes<1 || rule.WindowMinutes>1440 || rule.MinSamples<1 || rule.MinSamples>1000000 ||
		rule.Priority<0 || rule.Priority>1000 || rule.CooldownMinutes<0 || rule.CooldownMinutes>10080 ||
		(rule.Metric!="error_rate" && rule.Metric!="latency") ||
		!(rule.Threshold>0 && rule.Threshold<=86400) || rule.Metric=="error_rate" && rule.Threshold>100 ||
		(rule.Action!="block" && rule.Action!="pause" && rule.Action!="reduce" && rule.Action!="notify"){
		return common.NewMessage("Invalid parameters")
	}
	err:=DB.WithContext(ctx).Transaction(func(tx *gorm.DB)error{
		rule.Active,rule.Suppressed,rule.NextAt=false,false,0
		var count int64
		if err:=tx.Model(&Channel{}).Where("id = ?",rule.ChannelID).Count(&count).Error;err!=nil{return err}
		if count==0 && rule.Enabled{return gorm.ErrRecordNotFound}
		if rule.ID==0{
			if count==0{return gorm.ErrRecordNotFound}
			rule.Revision=1
			return tx.Create(&rule).Error
		}
		var previous AutomationRule
		if err:=lockForUpdate(tx).First(&previous,rule.ID).Error;err!=nil{return err}
		if previous.Revision!=rule.Revision{return common.NewMessage("Refresh the rules and try again.")}
		if previous.Active{
			if err:=previous.record(tx,"released",operator,0,0,common.GetTimestamp());err!=nil{return err}
		}
		rule.Revision++
		return tx.Save(&rule).Error
	})
	if err!=nil{return err}
	return RefreshAutomationControls(ctx)
}

func ReleaseAutomationRule(ctx context.Context,id,operator int)error{
	err:=DB.WithContext(ctx).Transaction(func(tx *gorm.DB)error{
		var rule AutomationRule
		if err:=lockForUpdate(tx).First(&rule,id).Error;err!=nil{return err}
		if !rule.Active{return nil}
		rule.Active,rule.Suppressed=false,true
		rule.Revision++
		if err:=tx.Save(&rule).Error;err!=nil{return err}
		return rule.record(tx,"released",operator,0,0,common.GetTimestamp())
	})
	if err!=nil{return err}
	return RefreshAutomationControls(ctx)
}

func EvaluateAutomation(ctx context.Context,now time.Time)error{
	var rules []AutomationRule
	if err:=DB.WithContext(ctx).Where("enabled = ?",true).Order("priority DESC, id ASC").Find(&rules).Error;err!=nil{return err}
	var result error
	for _,rule:=range rules{
		if err:=evaluateAutomationRule(ctx,rule,now);err!=nil{result=errors.Join(result,err)}
	}
	var pending []AutomationExecution
	if err:=DB.WithContext(ctx).Where("notify IS NOT NULL").Order("id ASC").Limit(100).Find(&pending).Error;err!=nil{return errors.Join(result,err)}
	// Deliver only committed transitions. Retain the outbox entry if the
	// alert subsystem is unavailable, including for manual releases.
	for _,entry:=range pending{
		if err:=RecordAutomationAlert(ctx,entry.RuleID,entry.ChannelID,entry.Name,*entry.Notify,entry.CreatedAt);err!=nil{return errors.Join(result,err)}
		if err:=DB.WithContext(ctx).Model(&entry).Update("notify",nil).Error;err!=nil{return errors.Join(result,err)}
	}
	return result
}

func evaluateAutomationRule(ctx context.Context,r AutomationRule,now time.Time)error {
	var stats struct{
		Samples int64
		ErrorRows int64
		Seconds float64
	}
	q:=LOG_DB.WithContext(ctx).Model(&Log{}).Where("channel_id = ? AND created_at >= ? AND created_at <= ?",r.ChannelID,now.Add(-time.Duration(r.WindowMinutes)*time.Minute).Unix(),now.Unix())
	switch r.Metric{
	case "error_rate":
		q=q.Where("type IN ?",[]int{LogTypeConsume,LogTypeError}).Select("COUNT(*) AS samples, COALESCE(SUM(CASE WHEN type = ? THEN 1 ELSE 0 END), 0) AS error_rows",LogTypeError)
	case "latency":
		q=q.Where("type = ? AND use_time >= 0",LogTypeConsume).Select("COUNT(*) AS samples, COALESCE(AVG(use_time), 0) AS seconds")
	default:return common.NewMessage("Invalid parameters")
	}
	if err:=q.Scan(&stats).Error;err!=nil{return err}
	if stats.Samples<int64(r.MinSamples){return nil}
	reading:=stats.Seconds
	if r.Metric=="error_rate"{reading=float64(stats.ErrorRows)*100/float64(stats.Samples)}
	breached:=reading>=r.Threshold
	if breached && (r.Active || r.Suppressed || r.NextAt>now.Unix()) || !breached && !r.Suppressed && (!r.Active || !r.AutoRecover){return nil}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB)error{
		var current AutomationRule
		if err:=lockForUpdate(tx).First(&current,r.ID).Error;err!=nil{return err}
		if current.Revision!=r.Revision{return nil}
		current.Revision++
		current.Active,current.Suppressed=breached,false
		event:="recovered"
		if breached{
			event="applied"
			current.NextAt=now.Add(time.Duration(r.CooldownMinutes)*time.Minute).Unix()
		}
		if err:=tx.Save(&current).Error;err!=nil{return err}
		if r.Suppressed{return nil}
		return current.record(tx,event,0,stats.Samples,reading,now.Unix())
	})
}
