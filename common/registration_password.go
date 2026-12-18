package common

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/cases"
	"golang.org/x/text/language"
)

const MaxRegistrationPasswordLength = 32

// Match the registration meter in web/src/components/password-strength-utils.ts.
var commonRegistrationPassword = regexp.MustCompile(`^(password|passw0rd|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon|abc123|111111|123123|123456)[\pN\pP\pS\pZ\t-\r\x{FEFF}]*$`)

func ValidRegistrationPasswordLength(password string) bool {
	length := utf8.RuneCountInString(password)
	return utf8.ValidString(password) && length >= MinAccountPasswordLength && length <= MaxRegistrationPasswordLength
}

func RegistrationPasswordMeetsFairStrength(password string) bool {
	if !ValidRegistrationPasswordLength(password) {
		return false
	}
	folded := cases.Lower(language.Und).String(password)
	first, size := utf8.DecodeRuneInString(folded)
	if commonRegistrationPassword.MatchString(folded) || strings.Trim(folded, string(first)) == "" {
		return false
	}
	for _, row := range []string{"0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm"} {
		start := strings.IndexRune(row, first)
		if start < 0 {
			continue
		}
		forward, backward := true, true
		for offset, char := range folded[size:] {
			step := (offset + 1) % len(row)
			forward = forward && rune(row[(start+step)%len(row)]) == char
			backward = backward && rune(row[(start+len(row)-step)%len(row)]) == char
			if !forward && !backward {
				break
			}
		}
		if forward || backward {
			return false
		}
	}
	if utf8.RuneCountInString(password) >= 12 {
		return true
	}
	var lower, upper, number, symbol bool
	for _, r := range password {
		lower = lower || unicode.IsLower(r)
		upper = upper || unicode.IsUpper(r)
		number = number || unicode.IsNumber(r)
		symbol = symbol || unicode.IsPunct(r) || unicode.IsSymbol(r)
	}
	kinds := 0
	for _, present := range []bool{lower, upper, number, symbol} {
		if present {
			kinds++
		}
	}
	return kinds >= 2
}
