package controller

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSiteImagesDoNotOverwriteExistingUploads(t *testing.T) {
	t.Chdir(t.TempDir())
	require.NoError(t, os.MkdirAll("uploads/logo", 0755))
	require.NoError(t, os.MkdirAll("uploads/favicon", 0755))
	require.NoError(t, os.WriteFile("uploads/logo/logo.png", []byte("legacy-qr-code"), 0644))
	require.NoError(t, os.WriteFile("uploads/favicon/favicon.png", []byte("legacy-icon"), 0644))
	previousLogo, previousFavicon := common.Logo, common.Favicon
	t.Cleanup(func() { common.Logo, common.Favicon = previousLogo, previousFavicon })
	common.Logo, common.Favicon = "/uploads/logo/logo.png?v=1", "/uploads/favicon/favicon.png?v=1"
	router := gin.New()
	router.POST("/logo", UploadLogoImage)
	router.POST("/favicon", UploadFaviconImage)
	router.POST("/contact", UploadContactImage)
	saved := map[string]string{}

	for _, upload := range []struct{ asset, data string }{
		{"contact", "first-qr-code"},
		{"contact", "second-qr-code"},
		{"logo", "new-logo"},
		{"favicon", "new-icon"},
		{"logo", "another-logo"},
	} {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		file, err := writer.CreateFormFile("file", "image.png")
		require.NoError(t, err)
		_, err = file.Write([]byte(upload.data))
		require.NoError(t, err)
		require.NoError(t, writer.Close())
		request := httptest.NewRequest(http.MethodPost, "/"+upload.asset, &body)
		request.Header.Set("Content-Type", writer.FormDataContentType())
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		require.Equal(t, http.StatusOK, response.Code)
		var result struct {
			Success bool `json:"success"`
			Data    struct {
				URL string `json:"url"`
			} `json:"data"`
		}
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
		require.True(t, result.Success)
		location, err := url.Parse(result.Data.URL)
		require.NoError(t, err)
		assert.True(t, strings.HasPrefix(location.Path, "/uploads/"+upload.asset+"/"))
		require.NotContains(t, saved, location.Path)
		saved[location.Path] = upload.data
	}
	for location, expected := range saved {
		data, err := os.ReadFile(filepath.FromSlash(strings.TrimPrefix(location, "/")))
		require.NoError(t, err)
		assert.Equal(t, expected, string(data))
	}
	legacy, err := os.ReadFile("uploads/logo/logo.png")
	require.NoError(t, err)
	assert.Equal(t, "legacy-qr-code", string(legacy))
	legacy, err = os.ReadFile("uploads/favicon/favicon.png")
	require.NoError(t, err)
	assert.Equal(t, "legacy-icon", string(legacy))
	assert.Equal(t, "/uploads/logo/logo.png?v=1", common.Logo)
	assert.Equal(t, "/uploads/favicon/favicon.png?v=1", common.Favicon)
}
