package controller

import (
	"bufio"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestConsoleEventsRequiresBrowserSession(t *testing.T) {
	writer := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(writer)
	c.Set("id", 17)
	ConsoleEvents(c)
	assert.Equal(t, http.StatusUnauthorized, writer.Code)
}

func TestConsoleEventsStream(t *testing.T) {
	engine := gin.New()
	engine.GET("/events", func(c *gin.Context) {
		c.Set("id", 17)
		c.Set("session_id", "fixture")
		c.Set("auth_version", int64(1))
		c.Set("session_version", int64(1))
		ConsoleEvents(c)
	})
	server := httptest.NewServer(engine)
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/events", nil)
	require.NoError(t, err)
	resp, err := server.Client().Do(req)
	require.NoError(t, err)
	defer resp.Body.Close()
	require.Equal(t, http.StatusOK, resp.StatusCode)
	assert.Contains(t, resp.Header.Get("Content-Type"), "text/event-stream")
	assert.Contains(t, resp.Header.Get("Cache-Control"), "no-store")
	reader := bufio.NewReader(resp.Body)
	next := func() string {
		for {
			line, err := reader.ReadString('\n')
			require.NoError(t, err)
			if data, ok := strings.CutPrefix(line, "data:"); ok {
				return strings.TrimSpace(data)
			}
		}
	}
	require.Equal(t, "ready", next())
	common.NotifyConsoleUser(18, common.ConsoleKeys)
	common.NotifyConsoleUser(17, common.ConsoleMessages)
	assert.Equal(t, "messages", next())
}
