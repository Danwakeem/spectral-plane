package mcp

import (
	"artifacts/internal/core"
	"artifacts/internal/jsonargs"
)

type tool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	run         func(*core.Service, jsonargs.Object) (any, error)
}

func schema(properties map[string]any, required ...string) map[string]any {
	return map[string]any{"type": "object", "properties": properties, "required": required}
}

var (
	idSchema    = map[string]any{"type": "string", "description": "Artifact ID"}
	titleSchema = map[string]any{
		"type": "string", "minLength": 1,
		"description": "Title; at most 200 code points after trimming",
	}
	htmlSchema = map[string]any{
		"type": "string", "minLength": 1,
		"description": "HTML document; at most 1048576 bytes of UTF-8",
	}
)

var tools = []tool{
	{
		Name:        "publish_artifact",
		Description: "Create a new artifact (version 1).",
		InputSchema: schema(map[string]any{"title": titleSchema, "html": htmlSchema}, "title", "html"),
		run:         publish,
	},
	{
		Name:        "get_artifact",
		Description: "Get the latest or a specific version of an artifact.",
		InputSchema: schema(map[string]any{
			"id":      idSchema,
			"version": map[string]any{"type": "integer", "minimum": 1},
		}, "id"),
		run: get,
	},
	{
		Name:        "update_artifact",
		Description: "Append a new version if expected_version is the latest version.",
		InputSchema: schema(map[string]any{
			"id":               idSchema,
			"expected_version": map[string]any{"type": "integer", "minimum": 1},
			"html":             htmlSchema,
			"title":            titleSchema,
		}, "id", "expected_version", "html"),
		run: update,
	},
	{
		Name:        "list_versions",
		Description: "List an artifact's versions, oldest first.",
		InputSchema: schema(map[string]any{
			"id": idSchema,
			"limit": map[string]any{
				"type": "integer", "minimum": 1, "maximum": core.MaxLimit, "default": core.DefaultLimit,
			},
			"cursor": map[string]any{"type": "string", "description": "next_cursor from a previous page"},
		}, "id"),
		run: list,
	},
}

func requiredID(args jsonargs.Object) (string, error) {
	id, err := args.String("id")
	if err != nil {
		return "", err
	}
	if id == nil {
		return "", core.Invalid("id is required")
	}
	return *id, nil
}

// optionalString treats an absent field as empty, which the core rejects.
func optionalString(args jsonargs.Object, name string) (string, error) {
	s, err := args.String(name)
	if err != nil || s == nil {
		return "", err
	}
	return *s, nil
}

func publish(svc *core.Service, args jsonargs.Object) (any, error) {
	title, err := optionalString(args, "title")
	if err != nil {
		return nil, err
	}
	html, err := optionalString(args, "html")
	if err != nil {
		return nil, err
	}
	return svc.Publish(core.PublishInput{Title: title, HTML: html})
}

func get(svc *core.Service, args jsonargs.Object) (any, error) {
	id, err := requiredID(args)
	if err != nil {
		return nil, err
	}
	version, err := args.Int("version")
	if err != nil {
		return nil, err
	}
	return svc.Get(core.GetInput{ID: id, Version: version})
}

func update(svc *core.Service, args jsonargs.Object) (any, error) {
	id, err := requiredID(args)
	if err != nil {
		return nil, err
	}
	title, err := args.String("title")
	if err != nil {
		return nil, err
	}
	html, err := optionalString(args, "html")
	if err != nil {
		return nil, err
	}
	expected, err := args.Int("expected_version")
	if err != nil {
		return nil, err
	}
	in := core.UpdateInput{ID: id, Title: title, HTML: html}
	if expected != nil {
		in.ExpectedVersion = *expected // absent stays 0, which the core rejects
	}
	return svc.Update(in)
}

func list(svc *core.Service, args jsonargs.Object) (any, error) {
	id, err := requiredID(args)
	if err != nil {
		return nil, err
	}
	limit, err := args.Int("limit")
	if err != nil {
		return nil, err
	}
	cursor, err := args.String("cursor")
	if err != nil {
		return nil, err
	}
	return svc.ListVersions(core.ListInput{ID: id, Limit: limit, Cursor: cursor})
}
