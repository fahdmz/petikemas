package main

import (
	"context"
	"testing"
)

func TestRunContainer(t *testing.T) {
	ctx := context.Background()
	name := "petikemas-test"
	t.Cleanup(func() { removeContainer(ctx, name) })

	address, err := runContainer(ctx, name, appTemplates["uptime-kuma"])
	if err != nil {
		t.Fatal(err)
	}
	t.Log("running at", address)
}
