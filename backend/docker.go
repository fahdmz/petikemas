package main

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
)

type appTemplate struct {
	Name        string
	Description string
	Image       string
	Port        string
	Price       int64
}

var appTemplates = map[string]appTemplate{
	"uptime-kuma": {
		Name:        "Uptime Kuma",
		Description: "Memantau apakah website kamu online",
		Image:       "louislam/uptime-kuma:1",
		Port:        "3001",
		Price:       15000,
	}, "n8n": {
		Name:        "n8n",
		Description: "Menjalankan tugas otomatis",
		Image:       "n8nio/n8n:3.7.8",
		Port:        "5678",
		Price:       20000,
	},
}

const appNetwork = "petikemas-apps"

func ensureNetwork(ctx context.Context) error {
	err := exec.CommandContext(ctx, "docker", "network", "inspect", appNetwork).Run()
	if err == nil {
		return nil
	}

	out, err := exec.CommandContext(ctx, "docker", "network", "create",
		"--opt", "com.docker.network.bridge.enable_icc=false",
		appNetwork).CombinedOutput()
	if err != nil && !strings.Contains(string(out), "already exists") {
		return fmt.Errorf("docker network create: %w: %s", err, out)
	}
	return nil
}

func runContainer(ctx context.Context, name string, app appTemplate) (string, error) {
	err := ensureNetwork(ctx)
	if err != nil {
		return "", err
	}

	out, err := exec.CommandContext(ctx, "docker", "run", "-d",
		"--name", name,
		"--memory", "512m",
		"--cpus", "0.5",
		"--pids-limit", "256",
		"--security-opt", "no-new-privileges",
		"--network", appNetwork,
		"-p", "127.0.0.1::"+app.Port,
		app.Image).CombinedOutput()

	if err != nil {
		return "", fmt.Errorf("docker run: %w: %s", err, out)
	}

	out, err = exec.CommandContext(ctx, "docker", "port", name, app.Port).Output()
	if err != nil {
		return "", fmt.Errorf("docker port: %w", err)
	}

	return strings.TrimSpace(string(out)), nil
}

func removeContainer(ctx context.Context, name string) error {
	out, err := exec.CommandContext(ctx, "docker", "rm", "-f", name).CombinedOutput()
	if err != nil && !strings.Contains(string(out), "No such container") {
		return fmt.Errorf("docker rm: %w: %s", err, out)
	}
	return nil
}
