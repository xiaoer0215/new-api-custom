package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLoginNoticesOnlyOnChangedIP(t *testing.T) {
	user, _ := setupSecurityEnrollmentTest(t)
	for _, ip := range []string{"192.0.2.1", "192.0.2.1", "::ffff:192.0.2.1", "", "not-an-ip", "::"} {
		model.RecordSuccessfulLogin(user.Id, ip, "password")
	}
	messages, _, err := model.GetUserSiteMessages(user.Id, 1, 10)
	require.NoError(t, err)
	require.Empty(t, messages)

	model.RecordSuccessfulLogin(user.Id, "2001:db8::42", "passkey")
	model.RecordSuccessfulLogin(user.Id, "2001:0db8:0:0:0:0:0:42", "password")
	messages, _, err = model.GetUserSiteMessages(user.Id, 1, 10)
	require.NoError(t, err)
	require.Len(t, messages, 1)
	message := messages[0]
	assert.Equal(t, "account.login", message.Source)
	assert.Contains(t, message.ContentZh, "2001:db8::42")
	assert.Contains(t, message.ContentEn, "2001:db8::42")
	assert.Contains(t, message.ContentZh, "通行密钥")
	assert.NotContains(t, message.ContentEn, "192.0.2.1")
	assert.Positive(t, message.CreatedAt)
	model.RecordSuccessfulLogin(user.Id, "192.0.2.1", "password")
	count, err := model.CountUnreadSiteMessages(user.Id)
	require.NoError(t, err)
	assert.EqualValues(t, 2, count)
}

func TestSiteMessageCategoryAndReadState(t *testing.T) {
	user, _ := setupSecurityEnrollmentTest(t)
	target := model.MailBroadcastTarget{Id: user.Id, Username: user.Username}
	require.NoError(t, createBroadcastSiteMessage(MailBroadcastRequest{
		InboxCategory: "feature", InboxSubjectZh: "更新", InboxContentZh: "<p>新功能</p>",
	}, target, common.GetTimestamp(), "test-batch", "https://example.test"))
	model.RecordSuccessfulLogin(user.Id, "192.0.2.1", "password")
	model.RecordSuccessfulLogin(user.Id, "192.0.2.2", "oauth:github")
	router := gin.New()
	router.Use(func(c *gin.Context) { c.Set("id", user.Id) })
	router.GET("/messages", ListSiteMessages)
	router.POST("/messages/:id/read", MarkSiteMessageRead)
	router.PUT("/messages/:id", AdminUpdateSiteMessage)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/messages", nil))
	var list struct {
		Success bool `json:"success"`
		Data    struct {
			Items  []model.SiteMessage `json:"items"`
			Unread int                 `json:"unread"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &list))
	require.True(t, list.Success)
	require.Len(t, list.Data.Items, 2)
	assert.Equal(t, 2, list.Data.Unread)
	login, broadcast := list.Data.Items[0], list.Data.Items[1]
	assert.Equal(t, "security", login.Category)
	assert.Contains(t, login.ContentZh, "登录 IP：192.0.2.2")
	assert.Contains(t, login.ContentEn, "Sign-in IP: 192.0.2.2")
	assert.Contains(t, login.ContentZh, "第三方授权")
	assert.Equal(t, "feature", broadcast.Category)

	for _, tc := range []struct {
		ref, method, body string
		ok                bool
	}{
		{login.PublicId, http.MethodPut, `{"category":"feature","title_zh":"new"}`, false},
		{broadcast.PublicId, http.MethodPut, `{"category":"invalid"}`, false},
		{broadcast.PublicId, http.MethodPut, `{"category":"service","title_zh":"服务","content_zh":"A &amp; B &lt;Pro&gt;"}`, true},
		{login.PublicId + "/read", http.MethodPost, "", true},
	} {
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, httptest.NewRequest(tc.method, "/messages/"+tc.ref, strings.NewReader(tc.body)))
		var result struct {
			Success bool `json:"success"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &result))
		require.Equal(t, tc.ok, result.Success)
	}
	notice, err := model.GetUserSiteMessage(user.Id, login.PublicId)
	require.NoError(t, err)
	assert.True(t, notice.IsRead)
	assert.Equal(t, login.TitleZh, notice.TitleZh)
	edited, err := model.GetUserSiteMessage(user.Id, broadcast.PublicId)
	require.NoError(t, err)
	assert.Equal(t, "service", edited.Category)
	assert.Equal(t, "<strong>A &amp; B &lt;Pro&gt;</strong>", edited.ContentZh)
	unread, err := model.CountUnreadSiteMessages(user.Id)
	require.NoError(t, err)
	assert.EqualValues(t, 1, unread)
}
