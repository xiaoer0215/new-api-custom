package service

import (
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

const responsesRequiresOrigin = "responses_requires_origin"

// HasResponsesContinuation protects the original request even if a channel
// override removes a reference from its outbound body. Only check on a failed
// binding or retry, not on the ordinary successful path.
func HasResponsesContinuation(c *gin.Context) bool {
	if c == nil {
		return false
	}
	if c.GetBool(responsesRequiresOrigin) {
		return true
	}
	if c.Request == nil || c.Request.URL == nil {
		return false
	}
	switch strings.TrimSuffix(common.NormalizeRelayPath(c.Request.URL.Path), "/") {
	case "/v1/responses", "/v1/responses/compact":
		// GetBodyStorage rewinds its shared cursor. An in-flight transport
		// may still be reading it, so prefer an independent reader.
		if body, ok := common.GetContextKeyType[common.BodyStorage](c, common.KeyBodyStorage); ok {
			return body.Size() > 0 && responsesBodyNeedsOrigin(body)
		}
		if c.Request.Body == nil {
			return false
		}
		body, err := common.GetBodyStorage(c)
		if err != nil {
			return true
		}
		return body.Size() > 0 && responsesBodyNeedsOrigin(body)
	}
	return false
}

// GuardResponsesReplay covers references introduced by channel conversion,
// parameter overrides or request plugins. No body or upstream ID is retained.
func GuardResponsesReplay(c *gin.Context, body common.ReplayableBody) {
	if c != nil && body != nil && responsesBodyNeedsOrigin(body) {
		c.Set(responsesRequiresOrigin, true)
	}
}

func responsesBodyNeedsOrigin(body common.ReplayableBody) bool {
	var request struct {
		PreviousResponseID string            `json:"previous_response_id"`
		Conversation       common.RawMessage `json:"conversation"`
		Input              common.RawMessage `json:"input"`
	}
	if storage, ok := body.(common.BodyStorage); ok && !storage.IsDisk() {
		data, err := storage.Bytes()
		if err != nil || common.UnmarshalNoCopy(data, &request) != nil {
			return true
		}
	} else {
		reader, err := body.NewReader()
		if err != nil {
			return true
		}
		defer reader.Close()
		if err := common.DecodeJsonBody(reader, &request); err != nil {
			return true
		}
	}
	if request.PreviousResponseID != "" || (len(request.Conversation) > 0 && common.GetJsonType(request.Conversation) != "null") {
		return true
	}
	if common.GetJsonType(request.Input) != "array" {
		return false
	}
	var items []struct {
		Type string `json:"type"`
	}
	if err := common.UnmarshalNoCopy(request.Input, &items); err != nil {
		return true
	}
	for _, item := range items {
		if item.Type == "item_reference" {
			return true
		}
	}
	return false
}
