package main

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
)

type appTemplate struct {
	Image string
	Port  string
	Price int64
}

var appTemplates = map[string]appTemplate{
	"uptime-kuma": {Image: "louislam/uptime-kuma:1", Port: "3001", Price: 15000},
}

func runContainer(ctx context.Context, name string, app appTemplate) (string, error) {
	out, err := exec.CommandContext(ctx, "docker", "run", "-d",
		"--name", name,
		"--memory", "512m",
		"--cpus", "0.5",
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
