//! HTTP adapter: routing, headers and status codes only.

use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Method, StatusCode, header};
use axum::response::Response;
use http_body_util::BodyExt;
use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::capability::{
    Artifact, Code, Error, Get, Input, List, Publish, Result, Service, Update,
};
use crate::input;

const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;
/// An oversized body is read and discarded up to this size, so that the client
/// finishes sending and can read the 413 response.
const MAX_DRAINED_BYTES: usize = 16 * 1024 * 1024;

pub fn router(service: Service) -> Router {
    Router::new().fallback(handle).with_state(Arc::new(service))
}

async fn handle(State(service): State<Arc<Service>>, request: Request) -> Response {
    let (parts, body) = request.into_parts();
    let body = match read_body(body).await {
        Ok(body) => body,
        Err(e) => return error_response(&e),
    };
    // The core does blocking file I/O.
    tokio::task::spawn_blocking(move || {
        route(
            &service,
            &parts.method,
            parts.uri.path(),
            parts.uri.query(),
            &parts.headers,
            &body,
        )
        .unwrap_or_else(|e| error_response(&e))
    })
    .await
    .unwrap_or_else(|e| {
        eprintln!("artifacts: request handler failed: {e}");
        error_response(&Error::new(Code::InternalError, "internal error"))
    })
}

async fn read_body(mut body: Body) -> Result<Vec<u8>> {
    let mut data = Vec::new();
    let mut total = 0usize;
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|_| Error::invalid("could not read the request body"))?;
        if let Ok(chunk) = frame.into_data() {
            total = total.saturating_add(chunk.len());
            if total <= MAX_BODY_BYTES {
                data.extend_from_slice(&chunk);
            } else if total > MAX_DRAINED_BYTES {
                break;
            }
        }
    }
    if total > MAX_BODY_BYTES {
        return Err(Error::new(Code::TooLarge, "request body is too large"));
    }
    Ok(data)
}

fn route(
    service: &Service,
    method: &Method,
    path: &str,
    query: Option<&str>,
    headers: &HeaderMap,
    body: &[u8],
) -> Result<Response> {
    let segments: Vec<&str> = path.split('/').skip(1).collect();
    let given = |s: &str| Input::Given(s.to_string());

    match (method.as_str(), segments.as_slice()) {
        ("GET", ["healthz"]) => Ok(json_response(StatusCode::OK, &json!({"status": "ok"}))),

        ("POST", ["artifacts"]) => {
            let mut object = parse_object(body)?;
            let artifact = service.publish_artifact(Publish {
                title: input::string(&mut object, "title"),
                html: input::string(&mut object, "html"),
            })?;
            Ok(artifact_response(StatusCode::CREATED, &artifact))
        }

        ("GET", ["artifacts", id]) if !id.is_empty() => {
            let artifact = service.get_artifact(Get {
                id: given(id),
                version: Input::Absent,
            })?;
            Ok(conditional(headers, &artifact))
        }

        ("GET", ["artifacts", id, "versions", n]) if !id.is_empty() => {
            let artifact = service.get_artifact(Get {
                id: given(id),
                version: decimal(n),
            })?;
            Ok(conditional(headers, &artifact))
        }

        ("GET", ["artifacts", id, "versions"]) if !id.is_empty() => {
            let (limit, cursor) = list_query(query.unwrap_or(""));
            let page = service.list_versions(List {
                id: given(id),
                limit,
                cursor,
            })?;
            Ok(json_response(StatusCode::OK, &page))
        }

        ("PUT", ["artifacts", id]) if !id.is_empty() => update(service, id, headers, body),

        _ => Err(Error::not_found()),
    }
}

fn update(service: &Service, id: &str, headers: &HeaderMap, body: &[u8]) -> Result<Response> {
    let mut object = parse_object(body)?;
    let from_body = input::integer(&mut object, "expected_version");
    let from_header = if_match(headers);
    let used_if_match = from_header != Input::Absent;
    let expected_version = match (from_header, from_body) {
        (Input::Absent, body) => body,
        (header, Input::Absent) => header,
        (Input::Given(h), Input::Given(b)) if h == b => Input::Given(h),
        // Malformed, or the two disagree.
        _ => Input::Invalid,
    };

    let result = service.update_artifact(Update {
        id: Input::Given(id.to_string()),
        expected_version,
        html: input::string(&mut object, "html"),
        title: input::string(&mut object, "title"),
        require_precondition: true,
    });
    match result {
        Ok(artifact) => Ok(artifact_response(StatusCode::OK, &artifact)),
        Err(mut e) => {
            if used_if_match && e.code == Code::VersionConflict {
                e.code = Code::PreconditionFailed;
            }
            Err(e)
        }
    }
}

fn parse_object(body: &[u8]) -> Result<Map<String, Value>> {
    match serde_json::from_slice(body) {
        Ok(Value::Object(object)) => Ok(object),
        _ => Err(Error::invalid("the request body must be a JSON object")),
    }
}

/// A string of ASCII digits. Values beyond `u64` saturate: they are still
/// positive integers, just ones that no version reaches.
fn decimal(text: &str) -> Input<u64> {
    if text.is_empty() || !text.bytes().all(|b| b.is_ascii_digit()) {
        return Input::Invalid;
    }
    Input::Given(text.parse().unwrap_or(u64::MAX))
}

/// `If-Match` must be exactly one strong tag of the form `"v<n>"`.
fn if_match(headers: &HeaderMap) -> Input<u64> {
    let mut values = headers.get_all(header::IF_MATCH).iter();
    let Some(value) = values.next() else {
        return Input::Absent;
    };
    if values.next().is_some() {
        return Input::Invalid;
    }
    let digits = value
        .to_str()
        .ok()
        .and_then(|v| v.strip_prefix("\"v")?.strip_suffix('"'));
    match digits {
        Some(d) if !d.starts_with('0') => decimal(d),
        _ => Input::Invalid,
    }
}

/// `If-None-Match` uses weak comparison (RFC 9110 section 13.1.2).
fn none_match_hits(headers: &HeaderMap, etag: &str) -> bool {
    headers
        .get_all(header::IF_NONE_MATCH)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .any(|tag| tag == "*" || tag.strip_prefix("W/").unwrap_or(tag) == etag)
}

fn list_query(query: &str) -> (Input<u64>, Input<String>) {
    let mut limit = Input::Absent;
    let mut cursor = Input::Absent;
    for pair in query.split('&') {
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        match percent_decode(key).as_deref() {
            // A repeated parameter is invalid.
            Some("limit") => {
                limit = match (&limit, percent_decode(value)) {
                    (Input::Absent, Some(v)) => decimal(&v),
                    _ => Input::Invalid,
                }
            }
            Some("cursor") => {
                cursor = match (&cursor, percent_decode(value)) {
                    (Input::Absent, Some(v)) => Input::Given(v),
                    _ => Input::Invalid,
                }
            }
            _ => {}
        }
    }
    (limit, cursor)
}

fn percent_decode(text: &str) -> Option<String> {
    let mut out = Vec::with_capacity(text.len());
    let mut bytes = text.bytes();
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let high = char::from(bytes.next()?).to_digit(16)?;
            let low = char::from(bytes.next()?).to_digit(16)?;
            out.push((high * 16 + low) as u8);
        } else {
            out.push(b);
        }
    }
    String::from_utf8(out).ok()
}

fn etag(artifact: &Artifact) -> String {
    format!("\"v{}\"", artifact.version)
}

fn conditional(headers: &HeaderMap, artifact: &Artifact) -> Response {
    let tag = etag(artifact);
    if none_match_hits(headers, &tag) {
        return Response::builder()
            .status(StatusCode::NOT_MODIFIED)
            .header(header::ETAG, tag)
            .body(Body::empty())
            .expect("valid response");
    }
    artifact_response(StatusCode::OK, artifact)
}

fn artifact_response(status: StatusCode, artifact: &Artifact) -> Response {
    let mut response = json_response(status, artifact);
    response.headers_mut().insert(
        header::ETAG,
        etag(artifact).parse().expect("valid header value"),
    );
    response
}

fn json_response(status: StatusCode, value: &impl Serialize) -> Response {
    let body = serde_json::to_vec(value).expect("response types always serialize");
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body))
        .expect("valid response")
}

fn error_response(error: &Error) -> Response {
    let status = match error.code {
        Code::InvalidRequest => StatusCode::BAD_REQUEST,
        Code::TooLarge => StatusCode::PAYLOAD_TOO_LARGE,
        Code::NotFound => StatusCode::NOT_FOUND,
        Code::VersionConflict => StatusCode::CONFLICT,
        Code::PreconditionFailed => StatusCode::PRECONDITION_FAILED,
        Code::PreconditionRequired => StatusCode::PRECONDITION_REQUIRED,
        Code::InternalError => StatusCode::INTERNAL_SERVER_ERROR,
    };
    json_response(status, &json!({ "error": error }))
}
