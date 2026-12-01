package controller

import (
	"strings"

	"github.com/QuantumNous/new-api/common"
)

func isValidInviteLinkRegister(affCode string, inviterId int) bool {
	return (common.InviteOnlyRegisterEnabled || common.InviteOnlyRegisterQuickOnlyEnabled) &&
		strings.TrimSpace(affCode) != "" &&
		inviterId > 0
}

func checkNewUserRegistrationAllowed(affCode string, inviterId int) (allowed bool, inviteLinkRegister bool, message string) {
	inviteLinkRegister = isValidInviteLinkRegister(affCode, inviterId)
	if common.RegisterPageDisabled {
		if inviteLinkRegister {
			return true, true, ""
		}
		return false, false, "Registration is not available"
	}
	if !common.RegisterEnabled {
		if inviteLinkRegister {
			return true, true, ""
		}
		return false, false, "Only invite link registration is allowed"
	}
	return true, inviteLinkRegister, ""
}
