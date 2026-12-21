package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestGroupQualityAccess(t *testing.T) {
	old := common.OptionMap
	common.OptionMap = make(map[string]string)
	t.Cleanup(func() { common.OptionMap = old })
	for _, test := range []struct {
		config string
		role   int
		want   int
	}{
		{"", common.RoleCommonUser, 403},
		{`{"console":{"log":false}}`, common.RoleCommonUser, 403},
		{`{"console":{"group_quality":null}}`, common.RoleCommonUser, 403},
		{"", common.RoleAdminUser, 200},
		{`{"console":{"group_quality":true}}`, common.RoleCommonUser, 200},
		{`{"console":{"group_quality":false}}`, common.RoleCommonUser, 403},
		{`{"console":{"enabled":false,"group_quality":true}}`, common.RoleCommonUser, 403},
		{`{"console":{"group_quality":false}}`, common.RoleAdminUser, 200},
		{`{"console":{"enabled":false}}`, common.RoleRootUser, 200},
	} {
		common.OptionMap["SidebarModulesAdmin"] = test.config
		for _, path := range []string{"/api/group_quality", "/api/group_quality/svg/1"} {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodGet, path, nil)
			c.Set("role", test.role)
			GroupQualityAccess()(c)
			assert.Equal(t, test.want, w.Code, test.config)
			assert.Equal(t, test.want == 403, c.IsAborted())
		}
	}
}
