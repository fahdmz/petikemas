package main

import "testing"

func TestCost(t *testing.T) {
	m := aiModel{InputPrice: 10, OutputPrice: 40}
	if got := m.cost(78, 104); got != 5 {
		t.Fatalf("got %d, want 5", got)
	}
	if got := m.cost(1, 0); got != 1 {
		t.Fatalf("got %d, want 1", got)
	}
}
