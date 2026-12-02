//! MCP stdio adapter: newline-delimited JSON-RPC 2.0.

use std::io::{self, BufRead, Read, Write};

use serde::Serialize;
use serde_json::{Value, json};

use crate::capability::{Error, Service};
use crate::input::{self, Object};

pub const PROTOCOL_VERSION: &str = "2025-06-18";
/// Far above any valid message: 1 MiB of HTML is at most 6 MiB once escaped.
const MAX_LINE: usize = 16 * 1024 * 1024;

const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;
const INTERNAL_ERROR: i64 = -32603;

type RpcError = (i64, String);

/// Serves requests one at a time until the input closes.
pub fn serve(service: &Service, mut input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    let mut line = Vec::new();
    loop {
        line.clear();
        let read = (&mut input)
            .take(MAX_LINE as u64 + 1)
            .read_until(b'\n', &mut line)?;
        if read == 0 {
            return Ok(());
        }
        let response = if line.len() > MAX_LINE && line.last() != Some(&b'\n') {
            input.skip_until(b'\n')?;
            Some(error(Value::Null, INVALID_REQUEST, "message is too long"))
        } else if line.iter().all(u8::is_ascii_whitespace) {
            None
        } else {
            handle(service, &line)
        };
        if let Some(response) = response {
            serde_json::to_writer(&mut output, &response)?;
            output.write_all(b"\n")?;
            output.flush()?;
        }
    }
}

fn error(id: Value, code: i64, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

/// Returns the response to one message, if it calls for one.
fn handle(service: &Service, line: &[u8]) -> Option<Value> {
    let message: Value = match serde_json::from_slice(line) {
        Ok(v) => v,
        Err(_) => return Some(error(Value::Null, PARSE_ERROR, "parse error")),
    };
    let invalid = |id| Some(error(id, INVALID_REQUEST, "invalid request"));
    let Value::Object(message) = message else {
        return invalid(Value::Null);
    };
    let id = message.get("id").cloned();
    let Some(method) = message.get("method").and_then(Value::as_str) else {
        // A response from the client; we never send requests, so ignore it.
        if message.contains_key("result") || message.contains_key("error") {
            return None;
        }
        return invalid(id.unwrap_or(Value::Null));
    };
    let valid_version = message.get("jsonrpc").and_then(Value::as_str) == Some("2.0");
    let Some(id) = id else {
        return if valid_version {
            None
        } else {
            invalid(Value::Null)
        };
    };
    if !(id.is_string() || id.is_number()) {
        return invalid(Value::Null);
    }
    if !valid_version {
        return invalid(id);
    }
    let empty = Object::new();
    let params = match message.get("params") {
        None => &empty,
        Some(Value::Object(p)) => p,
        Some(_) => return Some(error(id, INVALID_PARAMS, "params must be an object")),
    };
    let result = match method {
        "initialize" => initialize(params),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({"tools": tools()})),
        "tools/call" => call_tool(service, params),
        _ => Err((METHOD_NOT_FOUND, format!("method not found: {method}"))),
    };
    Some(match result {
        Ok(result) => json!({"jsonrpc": "2.0", "id": id, "result": result}),
        Err((code, message)) => error(id, code, &message),
    })
}

fn initialize(params: &Object) -> Result<Value, RpcError> {
    if !params.get("protocolVersion").is_some_and(Value::is_string) {
        return Err((INVALID_PARAMS, "protocolVersion is required".into()));
    }
    // With a single supported version, negotiation always answers with it; a
    // client that cannot speak it is expected to disconnect.
    Ok(json!({
        "protocolVersion": PROTOCOL_VERSION,
        "capabilities": {"tools": {}},
        "serverInfo": {"name": "artifacts", "version": env!("CARGO_PKG_VERSION")},
    }))
}

fn tools() -> Value {
    let id = json!({"type": "string", "description": "Artifact ID"});
    let title = json!({
        "type": "string",
        "description": "1 to 200 characters after trimming whitespace",
    });
    let html = json!({
        "type": "string",
        "minLength": 1,
        "description": "HTML document, at most 1048576 bytes of UTF-8",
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
            "Append a new version, only if expected_version is the latest version.",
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
            "List version summaries of an artifact, oldest first.",
            json!({
                "id": id,
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
                "cursor": {"type": "string", "description": "next_cursor of the previous page"},
            }),
            &["id"],
        ),
    ])
}

fn call_tool(service: &Service, params: &Object) -> Result<Value, RpcError> {
    let name = params
        .get("name")
        .and_then(Value::as_str)
        .ok_or((INVALID_PARAMS, "tool name is required".to_owned()))?;
    let tool: fn(&Service, &Object) -> Result<Value, Error> = match name {
        "publish_artifact" => publish,
        "get_artifact" => get,
        "update_artifact" => update,
        "list_versions" => list,
        _ => return Err((INVALID_PARAMS, format!("unknown tool: {name}"))),
    };
    let empty = Object::new();
    let args = match params.get("arguments") {
        None => &empty,
        Some(Value::Object(a)) => a,
        Some(_) => return Err((INVALID_PARAMS, "arguments must be an object".into())),
    };
    let (structured, is_error) = match tool(service, args) {
        Ok(value) => (value, false),
        Err(e) => {
            let (code, message, current) = input::describe(&e);
            if matches!(e, Error::Internal(_)) {
                return Err((INTERNAL_ERROR, message));
            }
            (input::error_object(code, &message, current), true)
        }
    };
    Ok(json!({
        "content": [{"type": "text", "text": structured.to_string()}],
        "structuredContent": structured,
        "isError": is_error,
    }))
}

fn to_value(output: impl Serialize) -> Result<Value, Error> {
    serde_json::to_value(output).map_err(|e| Error::Internal(e.into()))
}

fn publish(service: &Service, args: &Object) -> Result<Value, Error> {
    let args = input::publish(args)?;
    to_value(service.publish_artifact(args.title, args.html)?)
}

fn get(service: &Service, args: &Object) -> Result<Value, Error> {
    let id = input::id(args)?;
    let version = input::version(args, "version")?;
    to_value(service.get_artifact(id, version)?)
}

fn update(service: &Service, args: &Object) -> Result<Value, Error> {
    let id = input::id(args)?;
    let args = input::update(args)?;
    let expected = args
        .expected_version
        .ok_or_else(|| Error::invalid("expected_version is required"))?;
    to_value(service.update_artifact(id, expected, args.html, args.title)?)
}

fn list(service: &Service, args: &Object) -> Result<Value, Error> {
    let id = input::id(args)?;
    let limit = input::limit(args)?;
    let cursor = input::cursor(args)?;
    to_value(service.list_versions(id, limit, cursor)?)
}
