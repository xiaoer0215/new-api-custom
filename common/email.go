package common

import (
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"mime"
	"net"
	"net/smtp"
	"net/textproto"
	"strconv"
	"strings"
	"time"
)

// A delivery must use the same server, TLS policy and credentials throughout,
// even if the administrator edits the mail settings during the handshake.
type smtpSettings struct {
	server             string
	port               int
	from               string
	username           string
	password           string
	implicitTLS        bool
	startTLS           bool
	insecureSkipVerify bool
	forceLogin         bool
}

func smtpSettingsSnapshot() smtpSettings {
	OptionMapRWMutex.RLock()
	defer OptionMapRWMutex.RUnlock()
	return smtpSettingsLocked()
}

func smtpSettingsLocked() smtpSettings {
	return smtpSettings{
		server:             SMTPServer,
		port:               SMTPPort,
		from:               SMTPFrom,
		username:           SMTPAccount,
		password:           SMTPToken,
		implicitTLS:        SMTPSSLEnabled || (SMTPPort == 465 && !SMTPStartTLSEnabled),
		startTLS:           SMTPStartTLSEnabled,
		insecureSkipVerify: SMTPInsecureSkipVerify,
		forceLogin:         SMTPForceAuthLogin,
	}
}

func generateMessageID(from string) (string, error) {
	_, domain, ok := strings.Cut(from, "@")
	if !ok {
		return "", fmt.Errorf("invalid SMTP account")
	}
	return fmt.Sprintf("<%d.%s@%s>", time.Now().UnixNano(), GetRandomString(12), domain), nil
}

func (s smtpSettings) newClient(addr string) (*smtp.Client, error) {
	// Bound the whole exchange, including the greeting, TLS handshake and DATA.
	deadline := time.Now().Add(20 * time.Second)
	dialer := net.Dialer{Deadline: deadline}
	conn, err := dialer.Dial("tcp", addr)
	if err != nil {
		return nil, err
	}
	if err := conn.SetDeadline(deadline); err != nil {
		_ = conn.Close()
		return nil, err
	}
	config := &tls.Config{
		ServerName:         s.server,
		InsecureSkipVerify: s.insecureSkipVerify, // #nosec G402 -- admin-controlled SMTP compatibility option.
	}
	if s.implicitTLS {
		conn = tls.Client(conn, config)
	}
	client, err := smtp.NewClient(conn, s.server)
	if err != nil {
		_ = conn.Close()
		return nil, err
	}
	if s.startTLS && !s.implicitTLS {
		if supported, _ := client.Extension("STARTTLS"); !supported {
			_ = client.Close()
			return nil, fmt.Errorf("SMTP server does not support STARTTLS")
		}
		if err := client.StartTLS(config); err != nil {
			_ = client.Close()
			return nil, err
		}
	}
	return client, nil
}

func SendEmail(subject string, receiver string, content string) error {
	return sendSiteEmail("notification", subject, receiver, content)
}

// SendAuthEmail marks verification and reset messages explicitly. Translated
// subject lines must never decide whether a message is eligible for Cloudflare.
func SendAuthEmail(subject, receiver, content string) error {
	return sendSiteEmail("auth", subject, receiver, content)
}

func (settings smtpSettings) deliver(systemName, subject, receiver, content string) (string, error) {
	if settings.from == "" { // for compatibility
		settings.from = settings.username
	}
	id, err := generateMessageID(settings.from)
	if err != nil {
		return "auth", err
	}
	if settings.server == "" && settings.username == "" {
		return "auth", NewMessage("SMTP server is not configured")
	}
	encodedSubject := fmt.Sprintf("=?UTF-8?B?%s?=", base64.StdEncoding.EncodeToString([]byte(subject)))
	encodedFromName := mime.QEncoding.Encode("utf-8", systemName)
	mail := []byte(fmt.Sprintf("To: %s\r\n"+
		"From: %s <%s>\r\n"+
		"Subject: %s\r\n"+
		"Date: %s\r\n"+
		"Message-ID: %s\r\n"+ // 添加 Message-ID 头
		"Content-Type: text/html; charset=UTF-8\r\n\r\n%s\r\n",
		receiver, encodedFromName, settings.from, encodedSubject, time.Now().Format(time.RFC1123Z), id, content))
	addr := net.JoinHostPort(strings.Trim(settings.server, "[]"), strconv.Itoa(settings.port))
	client, err := settings.newClient(addr)
	if err != nil {
		return "failed", err
	}
	defer client.Close()
	if settings.username != "" && settings.password != "" {
		if err = client.Auth(&smtpAutoAuth{smtpSettings: settings}); err != nil {
			return "auth", err
		}
	}
	if err = client.Mail(settings.from); err != nil {
		return "failed", err
	}
	for receiver := range strings.SplitSeq(receiver, ";") {
		if err = client.Rcpt(receiver); err != nil {
			var reply *textproto.Error
			if errors.As(err, &reply) && reply.Code >= 500 {
				return "recipient", err
			}
			return "failed", err
		}
	}
	w, err := client.Data()
	if err != nil {
		return "failed", err
	}
	_, err = w.Write(mail)
	if err != nil {
		return "failed", err
	}
	err = w.Close()
	if err != nil {
		// Only an explicit SMTP negative reply proves that the server
		// declined the message. A lost final acknowledgement can mean success.
		var reply *textproto.Error
		if errors.As(err, &reply) && reply.Code >= 400 && reply.Code < 600 {
			return "failed", err
		}
		return "unknown", err
	}
	// The server acknowledged DATA. A subsequent QUIT error cannot undo
	// delivery and must not invite callers to send the same message again.
	if err = client.Quit(); err != nil {
		SysError(fmt.Sprintf("SMTP QUIT after message acceptance: %v", err))
	}
	return "success", nil
}
