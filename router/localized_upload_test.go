package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestLocalizedUploadRedirect(t *testing.T) {
	router := gin.New()
	router.Use(serveLocalizedUploadRedirect())
	for _, test := range []struct{ path, target string }{
		{"/zh/uploads/logo/logo.png?v=1", "/uploads/logo/logo.png?v=1"},
		{"/zh-TW/system-settings/uploads/contact/old.png", "/uploads/contact/old.png"},
		{"/ru/uploads/logo/../../private.txt", ""},
		{"/zh/wallet", ""},
		{"/api/uploads/file.png", ""},
	} {
		t.Run(test.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, test.path, nil))
			assert.Equal(t, test.target, response.Header().Get("Location"))
			if test.target != "" {
				assert.Equal(t, http.StatusTemporaryRedirect, response.Code)
			}
		})
	}
}
