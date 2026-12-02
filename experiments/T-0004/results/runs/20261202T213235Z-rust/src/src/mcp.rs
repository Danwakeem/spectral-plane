//! MCP stdio adapter: newline-delimited JSON-RPC 2.0.

use std::io::{self, BufRead, Write};

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::capability::{Get, List, Publish, Result, Service, Update};
use crate::input;

const PROTOCOL_VERSION: &str = "2025-06-18";

const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;

type RpcError = (i64, &'static str);

/// Serves requests one at a time until `reader` reaches end of file.
pub fn serve(
    service: &Service,
    mut reader: impl BufRead,
    mut writer: impl Write,
) -> io::Result<()> {
    let mut line = Vec::new();
    loop {
        line.clear();
        if reader.read_until(b'\n', &mut line)? == 0 {
            return Ok(());
        }
        if line.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        if let Some(response) = handle_line(service, &line) {
            serde_json::to_writer(&mut writer, &response)?;
            writer.write_all(b"\n")?;
            writer.flush()?;
        }
    }
}

fn handle_line(service: &Service, line: &[u8]) -> Option<Value> {
    let Ok(message) = serde_json::from_slice::<Value>(line) else {
        return Some(failure(Value::Null, (PARSE_ERROR, "parse error")));
    };
    let invalid = || Some(failure(Value::Null, (INVALID_REQUEST, "invalid request")));
    let Value::Object(mut message) = message else {
        return invalid();
    };
    let versioned = message.get("jsonrpc").and_then(Value::as_str) == Some("2.0");
    let id = message.remove("id");
    let method = match message.remove("method") {
        Some(Value::String(method)) if versioned => method,
        // A response from the client; this server sends no requests.
        None if message.contains_key("result") || message.contains_key("error") => return None,
        _ => return invalid(),
    };
    // Notifications get no response and have no effect.
    let id = id?;
    if !(id.is_string() || id.is_number()) {
        return invalid();
    }
    Some(match dispatch(service, &method, message.remove("params")) {
        Ok(result) => json!({"jsonrpc": "2.0", "id": id, "result": result}),
        Err(e) => failure(id, e),
    })
}

fn failure(id: Value, (code, message): RpcError) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

fn dispatch(
    service: &Service,
    method: &str,
    params: Option<Value>,
) -> std::result::Result<Value, RpcError> {
    match method {
        "initialize" => {
            let requested = params.as_ref().and_then(|p| p.get("protocolVersion"));
            if !requested.is_some_and(Value::is_string) {
                return Err((INVALID_PARAMS, "protocolVersion is required"));
            }
            // MCP: answer with the requested version if supported, otherwise
            // with one that is. Only one is, so the answer is always the same.
            Ok(json!({
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "artifacts", "version": env!("CARGO_PKG_VERSION")},
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({"tools": tools()})),
        "tools/call" => call(service, params),
        _ => Err((METHOD_NOT_FOUND, "method not found")),
    }
}

fn call(service: &Service, params: Option<Value>) -> std::result::Result<Value, RpcError> {
    let Some(Value::Object(mut params)) = params else {
        return Err((INVALID_PARAMS, "params must be an object"));
    };
    let Some(Value::String(name)) = params.remove("name") else {
        return Err((INVALID_PARAMS, "tool name is required"));
    };
    let mut args = match params.remove("arguments") {
        None => Map::new(),
        Some(Value::Object(args)) => args,
        Some(_) => return Err((INVALID_PARAMS, "arguments must be an object")),
    };
    let args = &mut args;

    Ok(match name.as_str() {
        "publish_artifact" => tool_result(service.publish_artifact(Publish {
            title: input::string(args, "title"),
            html: input::string(args, "html"),
        })),
        "get_artifact" => tool_result(service.get_artifact(Get {
            id: input::string(args, "id"),
            version: input::integer(args, "version"),
        })),
        "update_artifact" => tool_result(service.update_artifact(Update {
            id: input::string(args, "id"),
            expected_version: input::integer(args, "expected_version"),
            html: input::string(args, "html"),
            title: input::string(args, "title"),
            require_precondition: false,
        })),
        "list_versions" => tool_result(service.list_versions(List {
            id: input::string(args, "id"),
            limit: input::integer(args, "limit"),
            cursor: input::string(args, "cursor"),
        })),
        _ => return Err((INVALID_PARAMS, "unknown tool")),
    })
}

fn tool_result<T: Serialize>(result: Result<T>) -> Value {
    let (content, is_error) = match result {
        Ok(value) => (json!(value), false),
        Err(error) => (json!({ "error": error }), true),
    };
    json!({
        "content": [{"type": "text", "text": content.to_string()}],
        "structuredContent": content,
        "isError": is_error,
    })
}

fn tools() -> Value {
    let id = json!({"type": "string", "description": "Artifact ID"});
    let title = json!({
        "type": "string",
        "description": "1 to 200 Unicode code points after trimming whitespace",
    });
    let html = json!({
        "type": "string",
        "minLength": 1,
        "description": "A single HTML document, at most 1048576 bytes of UTF-8",
    });
    let tool = |name: &str, description: &str, properties: Value, required: &[&str]| {
        json!({
            "name": name,
            "description": description,
            "inputSchema": {"type": "object", "properties": properties, "required": required},
        })
    };
    json!([
        tool(
            "publish_artifact",
            "Publish a new HTML artifact as version 1.",
            json!({"title": title, "html": html}),
            &["title", "html"],
        ),
        tool(
            "get_artifact",
            "Get the latest or a specific version of an artifact.",
            json!({"id": id, "version": {"type": "integer", "minimum": 1}}),
            &["id"],
        ),
        tool(
            "update_artifact",
            "Append a new version, only if expected_version is the latest version. \
             Omit title to keep the previous one.",
            json!({
                "id": id,
                "expected_version": {"type": "integer", "minimum": 1},
                "html": html,
                "title": title,
            }),
            &["id", "expected_version", "html"],
        ),
        tool(
            "list_versions",
            "List version summaries, oldest first.",
            json!({
                "id": id,
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
                "cursor": {"type": "string", "description": "next_cursor from the previous page"},
            }),
            &["id"],
        ),
    ])
}
