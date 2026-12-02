//! HTTP adapter.

use std::io;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::response::Response;
use http_body_util::BodyExt;
use serde::Serialize;
use serde_json::{Value, json};

use crate::capability::{Artifact, Error, Limit, Service, Version};
use crate::input::{self, Object};

/// Large enough for any valid document: 1 MiB of HTML is at most 6 MiB once
/// JSON-escaped.
const MAX_BODY: usize = 8 * 1024 * 1024;
/// How much of an oversized body is read and discarded so that the client can
/// still receive the 413 response.
const MAX_DRAIN: usize = 32 * 1024 * 1024;

pub async fn serve(service: Arc<Service>, port: u16) -> io::Result<()> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
    eprintln!("artifacts: listening on http://{}", listener.local_addr()?);
    let app = Router::new().fallback(handle).with_state(service);
    axum::serve(listener, app).await
}

enum Failure {
    Core(Error),
    PreconditionFailed(u64),
    PreconditionRequired,
    BodyTooLarge,
}

impl From<Error> for Failure {
    fn from(e: Error) -> Self {
        Failure::Core(e)
    }
}

enum Route<'a> {
    Health,
    Publish,
    Get(&'a str),
    Update(&'a str),
    Version(&'a str, &'a str),
    Versions(&'a str),
}

fn route<'a>(method: &Method, path: &'a str) -> Option<Route<'a>> {
    let segments: Vec<&str> = path.strip_prefix('/')?.split('/').collect();
    if segments.iter().any(|s| s.is_empty()) {
        return None;
    }
    let get = method == Method::GET || method == Method::HEAD;
    match segments[..] {
        ["healthz"] if get => Some(Route::Health),
        ["artifacts"] if method == Method::POST => Some(Route::Publish),
        ["artifacts", id] if get => Some(Route::Get(id)),
        ["artifacts", id] if method == Method::PUT => Some(Route::Update(id)),
        ["artifacts", id, "versions"] if get => Some(Route::Versions(id)),
        ["artifacts", id, "versions", n] if get => Some(Route::Version(id, n)),
        _ => None,
    }
}

async fn handle(State(service): State<Arc<Service>>, request: Request) -> Response {
    let (parts, body) = request.into_parts();
    // The body is consumed even for requests that fail, within limits.
    let body = read_body(body).await;
    // The core does blocking filesystem work.
    let task = tokio::task::spawn_blocking(move || {
        let path = parts.uri.path();
        let Some(route) = route(&parts.method, path) else {
            return Err(Error::NotFound.into());
        };
        dispatch(&service, route, parts.uri.query(), &parts.headers, body?)
    });
    match task.await {
        Ok(Ok(response)) => response,
        Ok(Err(failure)) => failure_response(failure),
        Err(e) => failure_response(Error::Internal(io::Error::other(e)).into()),
    }
}

async fn read_body(mut body: Body) -> Result<Vec<u8>, Failure> {
    let mut data = Vec::new();
    let mut total = 0usize;
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|_| Error::invalid("could not read request body"))?;
        let Ok(chunk) = frame.into_data() else {
            continue;
        };
        total = total.saturating_add(chunk.len());
        if total <= MAX_BODY {
            data.extend_from_slice(&chunk);
        } else if total > MAX_DRAIN {
            break;
        }
    }
    if total > MAX_BODY {
        Err(Failure::BodyTooLarge)
    } else {
        Ok(data)
    }
}

fn dispatch(
    service: &Service,
    route: Route<'_>,
    query: Option<&str>,
    headers: &HeaderMap,
    body: Vec<u8>,
) -> Result<Response, Failure> {
    match route {
        Route::Health => Ok(json_response(StatusCode::OK, &json!({"status": "ok"}))),
        Route::Publish => {
            let args = input::publish(&parse_object(&body)?)?;
            let artifact = service.publish_artifact(args.title, args.html)?;
            Ok(artifact_response(StatusCode::CREATED, &artifact))
        }
        Route::Get(id) => {
            let artifact = service.get_artifact(id, None)?;
            Ok(conditional_response(headers, &artifact))
        }
        Route::Version(id, n) => {
            let n = positive_integer(n)
                .and_then(Version::new)
                .ok_or_else(|| Error::invalid("version must be a positive integer"))?;
            let artifact = service.get_artifact(id, Some(n))?;
            Ok(conditional_response(headers, &artifact))
        }
        Route::Versions(id) => {
            let (limit, cursor) = page_query(query.unwrap_or(""))?;
            let page = service.list_versions(id, limit, cursor.as_deref())?;
            Ok(json_response(StatusCode::OK, &page))
        }
        Route::Update(id) => update(service, id, headers, &body),
    }
}

fn update(
    service: &Service,
    id: &str,
    headers: &HeaderMap,
    body: &[u8],
) -> Result<Response, Failure> {
    // Order matters: validation, then precondition_required, then the core.
    let args = input::update(&parse_object(body)?)?;
    let if_match = parse_if_match(headers)?;
    let expected = match (if_match, args.expected_version) {
        (Some(a), Some(b)) if a != b => {
            return Err(Error::invalid("If-Match and expected_version disagree").into());
        }
        (Some(v), _) | (None, Some(v)) => v,
        (None, None) => return Err(Failure::PreconditionRequired),
    };
    match service.update_artifact(id, expected, args.html, args.title) {
        Ok(artifact) => Ok(artifact_response(StatusCode::OK, &artifact)),
        Err(Error::VersionConflict { current_version }) if if_match.is_some() => {
            Err(Failure::PreconditionFailed(current_version))
        }
        Err(e) => Err(e.into()),
    }
}

fn parse_object(body: &[u8]) -> Result<Object, Error> {
    match serde_json::from_slice(body) {
        Ok(Value::Object(object)) => Ok(object),
        _ => Err(Error::invalid("request body must be a JSON object")),
    }
}

/// Digits only; values too large for `u64` saturate (they name nothing).
fn positive_integer(s: &str) -> Option<u64> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some(s.parse().unwrap_or(u64::MAX)).filter(|&n| n >= 1)
}

fn page_query(query: &str) -> Result<(Option<Limit>, Option<String>), Error> {
    let mut limit = None;
    let mut cursor = None;
    for (name, value) in form_urlencoded::parse(query.as_bytes()) {
        let repeated = match name.as_ref() {
            "limit" => limit.replace(value).is_some(),
            "cursor" => cursor.replace(value).is_some(),
            _ => false,
        };
        if repeated {
            return Err(Error::invalid("repeated query parameter"));
        }
    }
    let limit = limit
        .map(|v| Limit::new(positive_integer(&v).unwrap_or(0)))
        .transpose()?;
    Ok((limit, cursor.map(|c| c.into_owned())))
}

/// `If-Match` must be absent or a single strong tag `"v<n>"`.
fn parse_if_match(headers: &HeaderMap) -> Result<Option<Version>, Error> {
    let mut values = headers.get_all(header::IF_MATCH).iter();
    let Some(value) = values.next() else {
        return Ok(None);
    };
    value
        .to_str()
        .ok()
        .filter(|_| values.next().is_none())
        .and_then(|v| v.trim().strip_prefix("\"v")?.strip_suffix('"'))
        .filter(|digits| !digits.starts_with('0'))
        .and_then(positive_integer)
        .and_then(Version::new)
        .map(Some)
        .ok_or_else(|| Error::invalid("malformed If-Match header"))
}

fn etag(version: u64) -> String {
    format!("\"v{version}\"")
}

/// Weak comparison, as RFC 9110 prescribes for `If-None-Match`.
fn none_match_hits(headers: &HeaderMap, tag: &str) -> bool {
    headers
        .get_all(header::IF_NONE_MATCH)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .any(|candidate| {
            candidate == "*" || candidate.strip_prefix("W/").unwrap_or(candidate) == tag
        })
}

fn conditional_response(headers: &HeaderMap, artifact: &Artifact) -> Response {
    let tag = etag(artifact.version);
    if !none_match_hits(headers, &tag) {
        return artifact_response(StatusCode::OK, artifact);
    }
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::NOT_MODIFIED;
    set_etag(&mut response, &tag);
    response
}

fn artifact_response(status: StatusCode, artifact: &Artifact) -> Response {
    let mut response = json_response(status, artifact);
    set_etag(&mut response, &etag(artifact.version));
    response
}

fn set_etag(response: &mut Response, tag: &str) {
    let value = HeaderValue::from_str(tag).expect("entity tags are visible ASCII");
    response.headers_mut().insert(header::ETAG, value);
}

fn json_response(status: StatusCode, body: &impl Serialize) -> Response {
    let bytes = serde_json::to_vec(body).expect("response types always serialize");
    let mut response = Response::new(Body::from(bytes));
    *response.status_mut() = status;
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    response
}

fn failure_response(failure: Failure) -> Response {
    let (status, (code, message, current)) = match failure {
        Failure::Core(e) => {
            let status = match e {
                Error::InvalidRequest(_) => StatusCode::BAD_REQUEST,
                Error::TooLarge(_) => StatusCode::PAYLOAD_TOO_LARGE,
                Error::NotFound => StatusCode::NOT_FOUND,
                Error::VersionConflict { .. } => StatusCode::CONFLICT,
                Error::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
            };
            (status, input::describe(&e))
        }
        Failure::PreconditionFailed(current) => (
            StatusCode::PRECONDITION_FAILED,
            (
                "precondition_failed",
                "If-Match does not match the latest version".into(),
                Some(current),
            ),
        ),
        Failure::PreconditionRequired => (
            StatusCode::PRECONDITION_REQUIRED,
            (
                "precondition_required",
                "If-Match header or expected_version is required".into(),
                None,
            ),
        ),
        Failure::BodyTooLarge => (
            StatusCode::PAYLOAD_TOO_LARGE,
            ("too_large", "request body is too large".into(), None),
        ),
    };
    json_response(status, &input::error_object(code, &message, current))
}
