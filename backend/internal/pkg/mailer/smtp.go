package mailer

import (
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"net"
	"net/mail"
	"net/netip"
	"net/smtp"
	"strconv"
	"strings"
	"time"
)

type SMTP struct {
	host, from, username, password string
	port                           int
	localDevelopment               bool
}

func NewSMTP(host string, port int, from, username, password string, development bool) (*SMTP, error) {
	if host == "" && from == "" && username == "" && password == "" {
		return nil, nil
	}
	addr, err := mail.ParseAddress(from)
	if host == "" || strings.ContainsAny(host, " \r\n/") || err != nil || addr.Address != from {
		return nil, fmt.Errorf("SMTP_HOST and a valid SMTP_FROM address are required")
	}
	if port < 1 || port > 65535 || (username == "") != (password == "") {
		return nil, fmt.Errorf("invalid SMTP port or credentials")
	}
	ip, _ := netip.ParseAddr(host)
	local := development && username == "" && (strings.EqualFold(host, "localhost") || ip.Unmap().IsLoopback())
	return &SMTP{host: host, port: port, from: from, username: username, password: password, localDevelopment: local}, nil
}

func (s *SMTP) SendPasswordReset(ctx context.Context, email, link string) error {
	recipient, err := mail.ParseAddress(email)
	if err != nil || recipient.Address != email {
		return fmt.Errorf("invalid reset email recipient")
	}
	addr := net.JoinHostPort(s.host, strconv.Itoa(s.port))
	config := &tls.Config{ServerName: s.host, MinVersion: tls.VersionTLS12}
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	var conn net.Conn
	if s.port == 465 {
		tlsDialer := &tls.Dialer{NetDialer: dialer, Config: config}
		conn, err = tlsDialer.DialContext(ctx, "tcp", addr)
	} else {
		conn, err = dialer.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return err
	}
	defer conn.Close()

	deadline := time.Now().Add(10 * time.Second)
	if ctxDeadline, ok := ctx.Deadline(); ok && ctxDeadline.Before(deadline) {
		deadline = ctxDeadline
	}
	if err := conn.SetDeadline(deadline); err != nil {
		return err
	}

	client, err := smtp.NewClient(conn, s.host)
	if err != nil {
		return err
	}
	defer client.Close()
	if s.port != 465 && !s.localDevelopment {
		if err := client.StartTLS(config); err != nil {
			return err
		}
	}
	if s.username != "" {
		if err := client.Auth(smtp.PlainAuth("", s.username, s.password, s.host)); err != nil {
			return err
		}
	}
	if err := client.Mail(s.from); err != nil {
		return err
	}
	if err := client.Rcpt(email); err != nil {
		return err
	}
	body, err := client.Data()
	if err != nil {
		return err
	}
	message := "From: " + (&mail.Address{Name: "RS Prima", Address: s.from}).String() + "\r\n" +
		"To: " + recipient.String() + "\r\n" +
		"Date: " + time.Now().UTC().Format(time.RFC1123Z) + "\r\n" +
		"Subject: Atur ulang kata sandi RS Prima\r\n" +
		"MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
		"Buka tautan ini untuk membuat kata sandi baru:\r\n\r\n" + link + "\r\n\r\n" +
		"Tautan hanya bisa digunakan sekali dan berlaku selama 20 menit.\r\n" +
		"Jika Anda tidak meminta perubahan ini, abaikan email ini.\r\n"
	if _, err := io.WriteString(body, message); err != nil {
		return err
	}
	if err := body.Close(); err != nil {
		return err
	}
	_ = client.Quit()
	return nil
}
