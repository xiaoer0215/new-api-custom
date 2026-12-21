package providerplugin

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPluginWebSocketWriteFailureCannotReplay(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var upgrader websocket.Upgrader
		session, err := upgrader.Upgrade(w, r, nil)
		if err == nil {
			_ = session.Close()
		}
	}))
	t.Cleanup(server.Close)
	session, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	require.NoError(t, err)
	require.NoError(t, session.Close())

	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	for _, message := range []jsplugin.WebSocketMessage{{Text: "begin"}, {IsBinary: true, Binary: []byte{1}}} {
		err = writeWebSocketMessage(session, message)
		require.Error(t, err)
		apiErr := types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusInternalServerError)
		assert.False(t, service.ShouldRetryRelayError(c, apiErr, 1))
	}
}
