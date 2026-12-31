package main

import (
	"crypto/tls"
	"fmt"
	"log"
	"net"
	"net/smtp"
	"time"
)

const (
	smtpHost = "smtp.gmail.com"
	smtpPort = "465"
)

func (s *server) sendCode(to, code string) error {
	if s.smtpUser == "" {
		log.Printf("sign-up code for %s: %s", to, code)
		return nil
	}

	dialer := &net.Dialer{Timeout: 10 * time.Second}
	conn, err := tls.DialWithDialer(dialer, "tcp", net.JoinHostPort(smtpHost, smtpPort), nil)
	if err != nil {
		return err
	}
	defer conn.Close()

	err = conn.SetDeadline(time.Now().Add(20 * time.Second))
	if err != nil {
		return err
	}

	client, err := smtp.NewClient(conn, smtpHost)
	if err != nil {
		return err
	}
	defer client.Close()

	err = client.Auth(smtp.PlainAuth("", s.smtpUser, s.smtpPassword, smtpHost))
	if err != nil {
		return err
	}
	err = client.Mail(s.smtpUser)
	if err != nil {
		return err
	}
	err = client.Rcpt(to)
	if err != nil {
		return err
	}

	body, err := client.Data()
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(body, "From: PetiKemas <%s>\r\n"+
		"To: <%s>\r\n"+
		"Subject: Kode PetiKemas kamu: %s\r\n"+
		"Date: %s\r\n"+
		"Content-Type: text/plain; charset=utf-8\r\n\r\n"+
		"Masukkan kode ini untuk menyelesaikan pendaftaran di PetiKemas:\r\n\r\n"+
		"%s\r\n\r\n"+
		"Kode berlaku 10 menit. Kalau kamu tidak mendaftar, abaikan email ini.\r\n",
		s.smtpUser, to, code, time.Now().Format(time.RFC1123Z), code)
	if err != nil {
		return err
	}
	err = body.Close()
	if err != nil {
		return err
	}
	return client.Quit()
}
