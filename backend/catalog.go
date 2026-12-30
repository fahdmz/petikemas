package main

import (
	"encoding/json"
	"maps"
	"net/http"
	"slices"
)

type catalogApp struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Price       int64  `json:"price"`
}

type catalogModel struct {
	ID          string `json:"id"`
	InputPrice  int64  `json:"input_price"`
	OutputPrice int64  `json:"output_price"`
}

func (s *server) catalog(w http.ResponseWriter, r *http.Request) {
	apps := []catalogApp{}
	for _, id := range slices.Sorted(maps.Keys(appTemplates)) {
		app := appTemplates[id]
		apps = append(apps, catalogApp{
			ID: id, Name: app.Name, Description: app.Description, Price: app.Price,
		})
	}

	models := []catalogModel{}
	for _, id := range slices.Sorted(maps.Keys(aiModels)) {
		model := aiModels[id]
		models = append(models, catalogModel{
			ID: id, InputPrice: model.InputPrice, OutputPrice: model.OutputPrice,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"apps": apps, "models": models})
}
