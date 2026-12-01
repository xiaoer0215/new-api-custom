package controller

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/require"
)

func TestResolveEmailLogoURLUsesRequestOrigin(t *testing.T) {
	previousLogo := common.Logo
	t.Cleanup(func() { common.Logo = previousLogo })

	common.Logo = "/uploads/logo/logo.png"
	require.Equal(t, "https://sub.example.com/uploads/logo/logo.png", resolveEmailLogoURL(common.Logo, "https://sub.example.com"))
	require.Equal(t, "https://cdn.example.com/logo.png", resolveEmailLogoURL("https://cdn.example.com/logo.png", "https://sub.example.com"))
}

func TestMailBroadcastTemplateContainsAbsoluteLogoURL(t *testing.T) {
	previousLogo := common.Logo
	previousSystemName := common.SystemName
	t.Cleanup(func() {
		common.Logo = previousLogo
		common.SystemName = previousSystemName
	})

	common.Logo = "/uploads/logo/logo.png"
	common.SystemName = "Test Site"
	req := MailBroadcastRequest{Content: `<html><body><img src="{{logo_url}}"><p>{{name}}</p></body></html>`, IsHTML: true}
	target := model.MailBroadcastTarget{Id: 7, Username: "tester", Email: "tester@example.com"}

	content := renderMailBroadcastContent(req, target, "https://sub.example.com")
	require.Contains(t, content, `src="https://sub.example.com/uploads/logo/logo.png"`)
	require.NotContains(t, content, `src="/uploads/logo/logo.png"`)
}

func TestTicketTemplateUsesRequestOriginForLogoAndLink(t *testing.T) {
	previousLogo := common.Logo
	previousSystemName := common.SystemName
	t.Cleanup(func() {
		common.Logo = previousLogo
		common.SystemName = previousSystemName
	})

	common.Logo = "/uploads/logo/logo.png"
	common.SystemName = "Test Site"
	ticket := &model.Ticket{Id: 12, TicketNo: "XH4EEKLC", Title: "Mail logo", Status: model.TicketStatusOpen}

	content := buildTicketNotificationContent(ticket, "Support Team", "Latest reply", "https://sub.example.com")
	require.Contains(t, content, `src="https://sub.example.com/uploads/logo/logo.png"`)
	require.Contains(t, content, "https://sub.example.com/console/ticket/XH4EEKLC")
	require.True(t, strings.Contains(content, "Latest reply"))
}
