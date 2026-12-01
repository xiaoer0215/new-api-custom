package controller

import (
	"strings"

	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

func paymentReturnPath(suffix string) string {
	base := strings.TrimRight(system_setting.ServerAddress, "/")
	return base + suffix
}

func paymentReturnPathForRequest(c *gin.Context, suffix string) string {
	base := strings.TrimRight(service.GetCallbackAddress(c), "/")
	return base + suffix
}
