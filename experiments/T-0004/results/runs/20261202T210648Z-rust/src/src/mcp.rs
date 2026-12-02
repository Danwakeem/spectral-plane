//! MCP stdio adapter: newline-delimited JSON-RPC 2.0. Business rules live in the core.

use std::io::{self, BufRead, Read, Write};

use serde::Serialize;
use serde_json::{Value, json};

use crate::args::{self, Object};
use crate::core::{Error, Service};
use crate::storage::Storage;

const PROTOCOL_VERSION: &str = "2025-06-18";
/// Comfortably above the largest valid message (1 MiB of html, fully escaped).
const MAX_LINE_BYTES: u64 = 16 * 1024 * 1024;

const PARSE_ERROR: i32 = -32700;
const INVALID_REQUEST: i32 = -32600;
const METHOD_NOT_FOUND: i32 = -32601;
const INVALID_PARAMS: i32 = -32602;
const INTERNAL_ERROR: i32 = -32603;

struct RpcError(i32, String);

/// Serves messages until `input` reaches end of file.
pub fn serve<S: Storage>(
    service: &Service<S>,
    mut input: impl BufRead,
    mut output: impl Write,
) -> io::Result<()> {
    let mut line = Vec::new();
    loop {
        line.clear();
        let read = (&mut input)
            .take(MAX_LINE_BYTES)
            .read_until(b'\n', &mut line)?;
        if read == 0 {
            return Ok(());
        }
        let response = if read as u64 == MAX_LINE_BYTES && !line.ends_with(b"\n") {
            input.skip_until(b'\n')?;
            Some(error_message(
                Value::Null,
                RpcError(PARSE_ERROR, "message too large".into()),
            ))
        } else if line.trim_ascii().is_empty() {
            None
        } else {
            handle_line(service, &line)
        };
        if let Some(response) = response {
            serde_json::to_writer(&mut output, &response)?;
            output.write_all(b"\n")?;
            output.flush()?;
        }
    }
}

fn error_message(id: Value, RpcError(code, message): RpcError) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

fn handle_line<S: Storage>(service: &Service<S>, line: &[u8]) -> Option<Value> {
    let invalid = |id| {
        Some(error_message(
            id,
            RpcError(INVALID_REQUEST, "invalid request".into()),
        ))
    };
    let mut message: Object = match serde_json::from_slice(line) {
        Ok(Value::Object(map)) => map,
        // Batches were removed from MCP in 2025-06-18.
        Ok(_) => return invalid(Value::Null),
        Err(_) => {
            return Some(error_message(
                Value::Null,
                RpcError(PARSE_ERROR, "parse error".into()),
            ));
        }
    };
    let id = message.remove("id");
    let reply_id = match &id {
        Some(v @ (Value::String(_) | Value::Number(_))) => v.clone(),
        _ => Value::Null,
    };
    let method = match message.remove("method") {
        Some(Value::String(m)) if message.get("jsonrpc") == Some(&json!("2.0")) => m,
        // A response to a request: we send none, so ignore it.
        None if message.contains_key("result") || message.contains_key("error") => return None,
        _ => return invalid(reply_id),
    };
    // A notification: never answered, and none of them require any action.
    id?;
    if reply_id.is_null() {
        return invalid(reply_id);
    }
    let params = match message.remove("params") {
        None => Ok(Object::new()),
        Some(Value::Object(p)) => Ok(p),
        Some(_) => Err(RpcError(INVALID_PARAMS, "params must be an object".into())),
    };
    Some(match params.and_then(|p| dispatch(service, &method, p)) {
        Ok(result) => json!({"jsonrpc": "2.0", "id": reply_id, "result": result}),
        Err(e) => error_message(reply_id, e),
    })
}

fn dispatch<S: Storage>(
    service: &Service<S>,
    method: &str,
    mut params: Object,
) -> Result<Value, RpcError> {
    match method {
        // Whatever the client asks for, answer with the only version we support;
        // the client disconnects if it cannot speak it.
        "initialize" => {
            if !params.get("protocolVersion").is_some_and(Value::is_string) {
                return Err(RpcError(
                    INVALID_PARAMS,
                    "protocolVersion is required".into(),
                ));
            }
            Ok(json!({
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "artifacts", "version": env!("CARGO_PKG_VERSION")},
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({"tools": tools()})),
        "tools/call" => {
            let Some(Value::String(name)) = params.remove("name") else {
                return Err(RpcError(INVALID_PARAMS, "name is required".into()));
            };
            let arguments = match params.remove("arguments") {
                None => Object::new(),
                Some(Value::Object(a)) => a,
                Some(_) => {
                    return Err(RpcError(
                        INVALID_PARAMS,
                        "arguments must be an object".into(),
                    ));
                }
            };
            call_tool(service, &name, arguments)
        }
        _ => Err(RpcError(METHOD_NOT_FOUND, "method not found".into())),
    }
}

fn call_tool<S: Storage>(
    service: &Service<S>,
    name: &str,
    mut a: Object,
) -> Result<Value, RpcError> {
    let outcome = match name {
        "publish_artifact" => (|| {
            let title = args::required(args::title(&mut a)?, "title")?;
            let html = args::html(&mut a)?;
            to_value(service.publish_artifact(title, html)?)
        })(),
        "get_artifact" => (|| {
            let id = args::id(&mut a)?;
            let version = args::version(&mut a, "version")?;
            to_value(service.get_artifact(&id, version)?)
        })(),
        "update_artifact" => (|| {
            let id = args::id(&mut a)?;
            let title = args::title(&mut a)?;
            let html = args::html(&mut a)?;
            let expected = args::required(
                args::version(&mut a, "expected_version")?,
                "expected_version",
            )?;
            to_value(service.update_artifact(&id, expected, html, title)?)
        })(),
        "list_versions" => (|| {
            let id = args::id(&mut a)?;
            let limit = args::limit(&mut a)?;
            let cursor = args::cursor(&mut a)?;
            to_value(service.list_versions(&id, limit, cursor.as_deref())?)
        })(),
        _ => return Err(RpcError(INVALID_PARAMS, "unknown tool".into())),
    };
    let (structured, is_error) = match outcome {
        Ok(value) => (value, false),
        Err(e @ Error::Internal(_)) => return Err(RpcError(INTERNAL_ERROR, e.to_string())),
        Err(e) => {
            let mut error = json!({"code": e.code(), "message": e.to_string()});
            if let Some(current) = e.current_version() {
                error["current_version"] = current.into();
            }
            (json!({"error": error}), true)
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

fn tools() -> Value {
    let id = json!({"type": "string", "description": "Artifact ID"});
    let title = json!({
        "type": "string",
        "description": "1 to 200 characters after trimming whitespace",
    });
    let html = json!({
        "type": "string",
        "minLength": 1,
        "description": "A single HTML document, at most 1048576 bytes of UTF-8",
    });
    let version = json!({"type": "integer", "minimum": 1});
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
            "Create a new artifact (version 1).",
            json!({"title": title, "html": html}),
            &["title", "html"],
        ),
        tool(
            "get_artifact",
            "Get the latest or a specific version of an artifact.",
            json!({"id": id, "version": version}),
            &["id"],
        ),
        tool(
            "update_artifact",
            "Append a new version if expected_version is the current latest version. \
             Omit title to keep the previous one.",
            json!({"id": id, "expected_version": version, "html": html, "title": title}),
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
