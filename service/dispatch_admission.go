package service

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
)

// The body is already buffered by the distributor. Do not re-read or parse it
// for a pressure estimate. Replace the estimate with reported usage at finish.
func PrepareDispatchAdmission(c *gin.Context, name string, outputLimit int) {
	d := CurrentChannelDispatch(c)
	if d == nil || d.Policy == nil || !d.Policy.Enabled {
		return
	}
	d.Model = name
	d.Group = common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	input := int64(1)
	if storage, ok := common.GetContextKeyType[common.BodyStorage](c, common.KeyBodyStorage); ok && storage != nil && strings.Contains(c.ContentType(), "json") {
		input = max(1, (storage.Size()+3)/4)
	}
	d.ReserveTokens = int(min(int64(2_000_000_001), input+int64(outputLimit)))
	d.RequestedOutput = outputLimit
}

// Refine the body-size estimate before billing or upstream I/O. Further
// attempts reuse the updated estimate even if the first channel had no limit.
func RefineDispatchAdmission(c *gin.Context, input, output int) *types.NewAPIError {
	d := CurrentChannelDispatch(c)
	if d == nil || d.Policy == nil || !d.Policy.Enabled {
		return nil
	}
	if input <= 0 {
		input = max(1, d.ReserveTokens-d.RequestedOutput)
	}
	output = max(d.RequestedOutput, output)
	// A value above the largest configurable TPM must still fail the check.
	const excess = 2_000_000_001
	d.ReserveTokens = int(min(int64(excess), int64(min(input, excess))+int64(min(output, excess))))
	if reason := d.Lease.Reestimate(d.ReserveTokens); reason != "" {
		d.BlockedReason = reason
		RecordDispatchReject(c, reason)
		return DispatchAdmissionError(reason)
	}
	return nil
}

func dispatchLimitError(reason string) *ChannelSelectError {
	status := http.StatusTooManyRequests
	if reason == "price_guard" || reason == "cooldown" || reason == "pool_cooldown" || reason == "shared_state_unavailable" || reason == "automation_block" || reason == "automation_pause" {
		status = http.StatusServiceUnavailable
	}
	if reason == "canceled" {
		status = http.StatusRequestTimeout
	}
	return &ChannelSelectError{StatusCode: status, Code: types.ErrorCode("channel_capacity_unavailable"), Message: "No channel currently available. Please retry later."}
}

func DispatchAdmissionError(reason string) *types.NewAPIError {
	failure := dispatchLimitError(reason)
	return types.NewErrorWithStatusCode(errors.New(failure.Message), failure.Code, failure.StatusCode, types.ErrOptionWithSkipRetry())
}

func RecordDispatchReject(c *gin.Context, reason string, status ...int) {
	d := CurrentChannelDispatch(c)
	if d != nil && d.BlockedReason != "" {
		reason = d.BlockedReason
	}
	code := dispatchLimitError(reason).StatusCode
	if reason == "no_available_channel" || reason == "setup_failed" {
		code = http.StatusServiceUnavailable
	}
	if len(status) > 0 {
		code = status[0]
	}
	RecordGatewayRejection(c, reason, code)
}

// Only record an explicit local refusal. A status code alone cannot tell an
// upstream 429/503 from a gateway rejection.
func RecordGatewayRejection(c *gin.Context, reason string, status int) {
	if c == nil || c.GetBool("dispatch_rejection_recorded") {
		return
	}
	c.Set("dispatch_rejection_recorded", true)
	row := model.DispatchEvent{
		RequestID: c.GetString(common.RequestIdKey), Reason: reason,
		Group:           common.GetContextKeyString(c, constant.ContextKeyUsingGroup),
		DispatchDetails: model.DispatchDetails{HTTPStatus: status},
	}
	if row.Group == "" {
		row.Group = common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	}
	if d := CurrentChannelDispatch(c); d != nil {
		if d.Group != "" {
			row.Group = d.Group
		}
		row.Model, row.ChannelID = d.Model, d.AdmittedID
	}
	model.RecordDispatchRejection(row)
}

func AdmitSelectedChannel(c *gin.Context, id int, name string) *types.NewAPIError {
	d := CurrentChannelDispatch(c)
	if why:=model.AutomationRejection(id,d!=nil && d.Sticky);why!=""{
		if d!=nil{d.BlockedReason=why}
		return DispatchAdmissionError(why)
	}
	if d == nil || d.Policy == nil || !d.Policy.Enabled {
		return nil
	}
	d.Model = name
	if group := common.GetContextKeyString(c, constant.ContextKeyAutoGroup); group != "" {
		d.Group = group
	}
	if d.Group == "" {
		d.Group = common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	}
	if why := d.Admit(id, false); why != "" {
		return DispatchAdmissionError(why)
	}
	AttachDispatchLeaseContext(c)
	reason := "weighted_draw"
	if _, pinned, _ := GetChannelConstraints(c).ResolvedPin(); pinned {
		reason = "pinned"
	} else if d.Sticky {
		reason = "affinity"
	}
	d.Trace(id, "select", reason)
	return nil
}

// AttachDispatchLeaseContext lets a failed Redis lease renewal cancel the
// current upstream request through the normal request context chain.
func AttachDispatchLeaseContext(c *gin.Context) {
	d := CurrentChannelDispatch(c)
	if c == nil || c.Request == nil || d == nil || d.Lease == nil {
		return
	}
	leaseContext := d.Lease.Context()
	if leaseContext == nil || c.Request.Context() == leaseContext {
		return
	}
	c.Request = c.Request.WithContext(leaseContext)
}

// The binding is updated only after a successful attempt.
func DispatchChannelKey(c *gin.Context, ch *model.Channel) (string, int, *types.NewAPIError) {
	d := CurrentChannelDispatch(c)
	if d == nil || !d.Policy.Applies(d.Group) || !d.Policy.StickyKeyEnabled || !ch.ChannelInfo.IsMultiKey || d.Session == "" {
		key, index, err := ch.GetNextEnabledKey()
		if err == nil && ch.ChannelInfo.IsMultiKey {
			d.TraceWithDetails(ch.Id, "key", "channel_key", model.DispatchDetails{KeySlot: index + 1})
		}
		return key, index, err
	}
	excluded := ""
	if previous := c.GetStringSlice("use_channel"); len(previous) > 0 && previous[len(previous)-1] == strconv.Itoa(ch.Id) {
		excluded = common.GetContextKeyString(c, constant.ContextKeyChannelKey)
	}
	key, index, err := d.GetSessionEnabledKey(ch, excluded)
	if err == nil {
		reason := "session_key"
		if d.SessionKeyChanged {
			if RequestPolicy(c).SessionMode == "strict" || HasResponsesContinuation(c) || RelayOutputStarted(c) {
				d.BlockedReason = "session_key_unavailable"
				d.Trace(ch.Id, "skip", d.BlockedReason)
				return "", 0, types.NewErrorWithStatusCode(errors.New("session key unavailable"), types.ErrorCode(d.BlockedReason), http.StatusServiceUnavailable, types.ErrOptionWithSkipRetry())
			}
			reason = "session_key_changed"
		}
		d.TraceWithDetails(ch.Id, "key", reason, model.DispatchDetails{KeySlot: index + 1})
	}
	return key, index, err
}

// The lease belongs to one attempt. Detach it before Finish cancels its
// context so task settlement and the next channel can still use the request.
// A cancellation that already happened (e.g. lost lease) must remain visible.
func endDispatchAdmission(c *gin.Context, d *model.DispatchRequest, outcome string) {
	if ctx := d.Lease.Context(); ctx != nil && d.Context != nil && c.Request != nil &&
		c.Request.Context() == ctx && ctx.Err() == nil {
		c.Request = c.Request.WithContext(d.Context)
	}
	d.EndAdmission(outcome)
}

func CompleteDispatch(c *gin.Context, outcome string, shared bool) {
	d := CurrentChannelDispatch(c)
	if d == nil || d.AdmittedID == 0 {
		return
	}
	if shared {
		model.CooldownDispatchCapacity(d.Policy, d.AdmittedID, true)
	}
	endDispatchAdmission(c, d, outcome)
	d.Sticky = false
}

func FinishDispatchRelay(c *gin.Context, apiErr *types.NewAPIError) {
	d := CurrentChannelDispatch(c)
	if d == nil || d.AdmittedID == 0 {
		return
	}
	if c.Request.Context().Err() != nil {
		CompleteDispatch(c, "neutral", false)
		return
	}
	if apiErr == nil && DispatchBindingAllowed(c) {
		CompleteDispatch(c, "success", false)
		return
	}
	if apiErr != nil && RelayErrorSource(apiErr) == "local" {
		CompleteDispatch(c, "neutral", false)
		return
	}
	limited := apiErr != nil && apiErr.StatusCode == http.StatusTooManyRequests
	if apiErr != nil && (limited || apiErr.StatusCode >= 500) || DispatchStreamFailed(c) {
		CompleteDispatch(c, "failure", limited)
		return
	}
	CompleteDispatch(c, "neutral", false)
}
