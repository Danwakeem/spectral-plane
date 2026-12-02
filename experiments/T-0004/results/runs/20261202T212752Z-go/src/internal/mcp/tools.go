package mcp

import (
	"artifacts/internal/core"
	"artifacts/internal/wire"
)

type object = map[string]any

type tool struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	InputSchema object `json:"inputSchema"`
}

func schema(required []string, properties object) object {
	return object{"type": "object", "properties": properties, "required": required}
}

var (
	idProp      = object{"type": "string", "description": "Artifact ID"}
	titleProp   = object{"type": "string", "description": "Non-empty, at most 200 characters after trimming"}
	htmlProp    = object{"type": "string", "minLength": 1, "description": "HTML document, at most 1048576 UTF-8 bytes"}
	versionProp = object{"type": "integer", "minimum": 1}
	limitProp   = object{"type": "integer", "minimum": 1, "maximum": core.MaxLimit, "default": core.DefaultLimit}
	cursorProp  = object{"type": "string", "description": "next_cursor from a previous page"}
)

var tools = []tool{
	{"publish_artifact", "Create a new artifact at version 1.",
		schema([]string{"title", "html"}, object{"title": titleProp, "html": htmlProp})},
	{"get_artifact", "Get the latest or a specific version of an artifact.",
		schema([]string{"id"}, object{"id": idProp, "version": versionProp})},
	{"update_artifact", "Append a new version if expected_version is the current latest.",
		schema([]string{"id", "expected_version", "html"},
			object{"id": idProp, "expected_version": versionProp, "html": htmlProp, "title": titleProp})},
	{"list_versions", "List version summaries, oldest first.",
		schema([]string{"id"}, object{"id": idProp, "limit": limitProp, "cursor": cursorProp})},
}

var runners = map[string]func(*core.Service, wire.Fields) (any, error){
	"publish_artifact": func(svc *core.Service, f wire.Fields) (any, error) {
		in, err := wire.Publish(f)
		if err != nil {
			return nil, err
		}
		return svc.Publish(in)
	},
	"get_artifact": func(svc *core.Service, f wire.Fields) (_ any, err error) {
		var in core.GetInput
		if in.ID, err = f.String("id"); err != nil {
			return nil, err
		}
		if in.Version, err = f.OptInt("version"); err != nil {
			return nil, err
		}
		return svc.Get(in)
	},
	"update_artifact": func(svc *core.Service, f wire.Fields) (_ any, err error) {
		var in core.UpdateInput
		if in.ID, err = f.String("id"); err != nil {
			return nil, err
		}
		if in.ExpectedVersion, err = f.Int("expected_version"); err != nil {
			return nil, err
		}
		if in.HTML, in.Title, err = wire.Content(f); err != nil {
			return nil, err
		}
		return svc.Update(in)
	},
	"list_versions": func(svc *core.Service, f wire.Fields) (_ any, err error) {
		var in core.ListInput
		if in.ID, err = f.String("id"); err != nil {
			return nil, err
		}
		if in.Limit, err = f.OptInt("limit"); err != nil {
			return nil, err
		}
		if in.Cursor, err = f.OptString("cursor"); err != nil {
			return nil, err
		}
		return svc.ListVersions(in)
	},
}
