package mcp

import (
	"artifacts/internal/core"
	"artifacts/internal/wire"
)

var runners = map[string]func(*core.Service, wire.Object) (any, error){
	"publish_artifact": func(s *core.Service, o wire.Object) (any, error) {
		in, err := wire.Publish(o)
		if err != nil {
			return nil, err
		}
		return s.Publish(in)
	},
	"get_artifact": func(s *core.Service, o wire.Object) (any, error) {
		id, err := wire.ID(o)
		if err != nil {
			return nil, err
		}
		version, err := o.Int("version")
		if err != nil {
			return nil, err
		}
		return s.Get(core.GetInput{ID: id, Version: version})
	},
	"update_artifact": func(s *core.Service, o wire.Object) (any, error) {
		id, err := wire.ID(o)
		if err != nil {
			return nil, err
		}
		title, html, expected, err := wire.Revision(o)
		if err != nil {
			return nil, err
		}
		if expected == nil {
			return nil, core.Errorf(core.InvalidRequest, "expected_version is required")
		}
		return s.Update(core.UpdateInput{ID: id, ExpectedVersion: *expected, HTML: html, Title: title})
	},
	"list_versions": func(s *core.Service, o wire.Object) (any, error) {
		id, err := wire.ID(o)
		if err != nil {
			return nil, err
		}
		limit, err := o.Int("limit")
		if err != nil {
			return nil, err
		}
		cursor, err := o.String("cursor")
		if err != nil {
			return nil, err
		}
		return s.ListVersions(core.ListInput{ID: id, Limit: limit, Cursor: cursor})
	},
}

type schema = map[string]any

func tool(name, description string, properties schema, required ...string) schema {
	return schema{
		"name":        name,
		"description": description,
		"inputSchema": schema{"type": "object", "properties": properties, "required": required},
	}
}

var (
	idProp    = schema{"type": "string", "description": "Artifact ID"}
	titleProp = schema{"type": "string", "description": "1 to 200 characters after trimming"}
	htmlProp  = schema{"type": "string", "minLength": 1, "description": "HTML document, at most 1048576 bytes of UTF-8"}
)

func positive(description string) schema {
	return schema{"type": "integer", "minimum": 1, "description": description}
}

var tools = []schema{
	tool("publish_artifact", "Publish a new HTML artifact as version 1.",
		schema{"title": titleProp, "html": htmlProp}, "title", "html"),
	tool("get_artifact", "Get the latest or a specific version of an artifact.",
		schema{"id": idProp, "version": positive("Version to fetch; omit for the latest")}, "id"),
	tool("update_artifact", "Append a new version if expected_version is still the latest.",
		schema{"id": idProp, "expected_version": positive("Current latest version"), "html": htmlProp, "title": titleProp},
		"id", "expected_version", "html"),
	tool("list_versions", "List version summaries, oldest first.",
		schema{
			"id":     idProp,
			"limit":  schema{"type": "integer", "minimum": 1, "maximum": core.MaxLimit, "default": core.DefaultLimit},
			"cursor": schema{"type": "string", "description": "next_cursor from a previous page"},
		}, "id"),
}
