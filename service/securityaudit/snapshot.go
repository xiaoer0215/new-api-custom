package securityaudit

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

type Segment struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

type Snapshot struct {
	RequestID  string    `json:"request_id"`
	SessionKey string    `json:"session_key"`
	UserID     int       `json:"user_id"`
	Username   string    `json:"username"`
	TokenID    int       `json:"token_id"`
	TokenName  string    `json:"token_name"`
	Group      string    `json:"group"`
	Endpoint   string    `json:"endpoint"`
	Model      string    `json:"model"`
	Text       string    `json:"text"`
	ScanText   string    `json:"scan_text,omitempty"`
	Hash       string    `json:"hash"`
	Full       string    `json:"full"`
	Length     int       `json:"length"`
	Images     []string  `json:"images,omitempty"`
	Segments   []Segment `json:"segments,omitempty"`
}

func ExtractSnapshot(c *gin.Context, body []byte) Snapshot {
	root := gjson.ParseBytes(body)
	if root.Get("type").String() == "response.create" && root.Get("response").IsObject() {
		root = root.Get("response")
	}
	s := Snapshot{RequestID: c.GetString(common.RequestIdKey), UserID: c.GetInt("id"), Username: c.GetString("username"), TokenID: c.GetInt("token_id"), TokenName: c.GetString("token_name"), Group: common.GetContextKeyString(c, constant.ContextKeyUsingGroup), Endpoint: c.Request.URL.Path, Model: root.Get("model").String(), Images: []string{}, Segments: []Segment{}}
	if s.Group == "" {
		s.Group = c.GetString("group")
	}
	s.SessionKey = auditSessionKey(c, gjson.ParseBytes(body), root)
	for _, field := range []string{"instructions", "system"} {
		if text := extractAuditContent(root.Get(field), &s.Images); text != "" {
			s.Segments = append(s.Segments, Segment{"system", text})
		}
	}
	for _, field := range []string{"messages", "input", "contents"} {
		sequence := root.Get(field)
		if sequence.Type == gjson.String {
			s.Segments = append(s.Segments, Segment{"user", sequence.String()})
			continue
		}
		sequence.ForEach(func(_, item gjson.Result) bool {
			role := item.Get("role").String()
			if role == "" {
				role = "user"
			}
			if role == "model" {
				role = "assistant"
			}
			text := extractAuditContent(item.Get("content"), &s.Images)
			if text == "" {
				text = extractAuditContent(item.Get("parts"), &s.Images)
			}
			if text == "" {
				for _, key := range []string{"text", "output", "arguments"} {
					if value := item.Get(key); value.Type == gjson.String {
						text = value.String()
						break
					}
				}
			}
			if text != "" {
				s.Segments = append(s.Segments, Segment{role, text})
			}
			return true
		})
	}
	if text := extractAuditContent(root.Get("systemInstruction.parts"), &s.Images); text != "" {
		s.Segments = append([]Segment{{"system", text}}, s.Segments...)
	}
	for _, field := range []string{"prompt", "query"} {
		if value := root.Get(field); value.Type == gjson.String {
			s.Segments = append(s.Segments, Segment{"user", value.String()})
		}
	}
	var lines []string
	for _, segment := range s.Segments {
		if strings.TrimSpace(segment.Text) != "" {
			lines = append(lines, segment.Role+": "+segment.Text)
		}
	}
	s.Text = strings.Join(lines, "\n\n")
	s.Length = len([]rune(s.Text))
	s.Full = string([]rune(s.Text)[:min(s.Length, 65536)])
	if s.Length > 65536 {
		s.Full += "\n[Audit storage truncated after 65536 characters]"
	}
	digestInput := s.Text
	if len(s.Images) > 0 {
		digestInput += "\nimages=" + strings.Join(s.Images, "\n")
	}
	digest := sha256.Sum256([]byte(digestInput))
	s.Hash = hex.EncodeToString(digest[:])
	return s
}

func extractAuditContent(value gjson.Result, images *[]string) string {
	if value.Type == gjson.String {
		return value.String()
	}
	var texts []string
	if value.IsArray() {
		value.ForEach(func(_, block gjson.Result) bool {
			if text := extractAuditContent(block, images); text != "" {
				texts = append(texts, text)
			}
			return true
		})
		return strings.Join(texts, "\n")
	}
	if !value.IsObject() {
		return ""
	}
	for _, field := range []string{"text", "content"} {
		if text := value.Get(field); text.Type == gjson.String {
			texts = append(texts, text.String())
		}
	}
	image := value.Get("image_url.url").String()
	if image == "" && value.Get("type").String() == "input_image" {
		image = value.Get("image_url").String()
	}
	if image == "" && value.Get("source.type").String() == "base64" {
		image = "data:" + value.Get("source.media_type").String() + ";base64," + value.Get("source.data").String()
	}
	if image != "" && len(*images) < 4 && len(image) <= 4<<20 {
		*images = append(*images, image)
	}
	return strings.Join(texts, "\n")
}

func (s Snapshot) LatestTurn() Snapshot {
	segments := slices.Clone(s.Segments)
	lastUser := -1
	for i := range segments {
		if segments[i].Role == "user" {
			lastUser = i
		}
	}
	if lastUser < 0 {
		return s
	}
	start := lastUser
	for i := lastUser - 1; i >= 0; i-- {
		if segments[i].Role == "assistant" {
			start = i
			break
		}
	}
	var texts []string
	if start != lastUser {
		texts = append(texts, segments[start].Role+": "+segments[start].Text)
	}
	texts = append(texts, segments[lastUser].Role+": "+segments[lastUser].Text)
	s.Text = strings.Join(texts, "\n\n")
	return s
}

func (s Snapshot) Preview() string { return fmt.Sprintf("[redacted] %d characters", s.Length) }
