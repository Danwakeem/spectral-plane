//! HTTP adapter: routing, headers, status codes. Business rules live in the core.

use std::io;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Method, StatusCode, header};
use axum::response::Response;
use http_body_util::BodyExt;
use serde::Serialize;
use serde_json::{Value, json};

use crate::args::{self, Object};
use crate::core::{Artifact, Error, Limit, Service, Version};
use crate::storage::Storage;

/// Larger than the specification's 2 MiB so that every valid html fits even when
/// JSON escaping expands it (up to six bytes per byte).
const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
/// How much of an oversized body is read and discarded so that the client can
/// receive the 413 instead of a connection reset.
const MAX_DRAIN_BYTES: usize = 32 * 1024 * 1024;

pub async fn serve<S: Storage + 'static>(service: Service<S>, port: u16) -> io::Result<()> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
    eprintln!("listening on http://{}", listener.local_addr()?);
    let app = Router::new()
        .fallback(handle::<S>)
        .with_state(Arc::new(service));
    axum::serve(listener, app).await
}

enum Failure {
    Core(Error),
    PreconditionFailed { current: u64 },
    PreconditionRequired,
}

impl From<Error> for Failure {
    fn from(e: Error) -> Self {
        Failure::Core(e)
    }
}

async fn handle<S: Storage + 'static>(
    State(service): State<Arc<Service<S>>>,
    request: Request,
) -> Response {
    let (parts, body) = request.into_parts();
    let body = if parts.method == Method::POST || parts.method == Method::PUT {
        match read_body(body).await {
            Ok(bytes) => bytes,
            Err(e) => return error_response(e.into()),
        }
    } else {
        Vec::new()
    };
    // Filesystem work is blocking, so keep it off the async workers.
    tokio::task::spawn_blocking(move || {
        route(
            &service,
            &parts.method,
            parts.uri.path(),
            parts.uri.query(),
            &parts.headers,
            &body,
        )
        .unwrap_or_else(error_response)
    })
    .await
    .unwrap_or_else(|e| error_response(Error::Internal(io::Error::other(e)).into()))
}

async fn read_body(mut body: Body) -> Result<Vec<u8>, Error> {
    let mut data = Vec::new();
    let mut total = 0usize;
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|_| Error::invalid("could not read request body"))?;
        if let Some(chunk) = frame.data_ref() {
            total = total.saturating_add(chunk.len());
            if total <= MAX_BODY_BYTES {
                data.extend_from_slice(chunk);
            } else if total > MAX_DRAIN_BYTES {
                break;
            }
        }
    }
    if total > MAX_BODY_BYTES {
        return Err(Error::TooLarge("request body is too large".into()));
    }
    Ok(data)
}

fn route<S: Storage>(
    service: &Service<S>,
    method: &Method,
    path: &str,
    query: Option<&str>,
    headers: &HeaderMap,
    body: &[u8],
) -> Result<Response, Failure> {
    let segments: Vec<&str> = match path.strip_prefix('/') {
        Some(rest) => rest.split('/').collect(),
        None => Vec::new(),
    };
    if segments.iter().any(|s| s.is_empty()) {
        return Err(Error::NotFound.into());
    }
    let get = method == Method::GET || method == Method::HEAD;

    match segments.as_slice() {
        ["healthz"] if get => Ok(json_response(StatusCode::OK, &json!({"status": "ok"}))),
        ["artifacts"] if method == Method::POST => {
            let mut fields = object(body)?;
            let title = args::required(args::title(&mut fields)?, "title")?;
            let html = args::html(&mut fields)?;
            let artifact = service.publish_artifact(title, html)?;
            Ok(artifact_response(StatusCode::CREATED, &artifact))
        }
        ["artifacts", id] if get => {
            let artifact = service.get_artifact(id, None)?;
            Ok(conditional_response(headers, &artifact))
        }
        ["artifacts", id] if method == Method::PUT => update(service, id, headers, body),
        ["artifacts", id, "versions"] if get => {
            let (limit, cursor) = page_query(query.unwrap_or(""))?;
            let page = service.list_versions(id, limit, cursor.as_deref())?;
            Ok(json_response(StatusCode::OK, &page))
        }
        ["artifacts", id, "versions", n] if get => {
            let n = args::decimal(n)
                .ok_or_else(|| Error::invalid("version must be a positive integer"))?;
            let artifact = service.get_artifact(id, Some(Version::new(n)?))?;
            Ok(conditional_response(headers, &artifact))
        }
        _ => Err(Error::NotFound.into()),
    }
}

fn update<S: Storage>(
    service: &Service<S>,
    id: &str,
    headers: &HeaderMap,
    body: &[u8],
) -> Result<Response, Failure> {
    // All validation comes before `precondition_required`.
    let mut fields = object(body)?;
    let title = args::title(&mut fields)?;
    let html = args::html(&mut fields)?;
    let from_body = args::version(&mut fields, "expected_version")?;
    let from_header = if_match(headers)?;

    let (expected, conditional) = match (from_header, from_body) {
        (Some(h), Some(b)) if h != b => {
            return Err(Error::invalid("If-Match and expected_version differ").into());
        }
        (Some(h), _) => (h, true),
        (None, Some(b)) => (b, false),
        (None, None) => return Err(Failure::PreconditionRequired),
    };

    match service.update_artifact(id, expected, html, title) {
        Ok(artifact) => Ok(artifact_response(StatusCode::OK, &artifact)),
        Err(Error::VersionConflict { current }) if conditional => {
            Err(Failure::PreconditionFailed { current })
        }
        Err(e) => Err(e.into()),
    }
}

fn object(body: &[u8]) -> Result<Object, Error> {
    match serde_json::from_slice(body) {
        Ok(Value::Object(map)) => Ok(map),
        _ => Err(Error::invalid("request body must be a JSON object")),
    }
}

/// `If-Match` must be absent or a single strong tag `"v<n>"`.
fn if_match(headers: &HeaderMap) -> Result<Option<Version>, Error> {
    let mut values = headers.get_all(header::IF_MATCH).iter();
    let Some(value) = values.next() else {
        return Ok(None);
    };
    let version = value
        .to_str()
        .ok()
        .filter(|_| values.next().is_none())
        .and_then(|v| v.trim().strip_prefix("\"v")?.strip_suffix('"'))
        .filter(|digits| !digits.starts_with('0'))
        .and_then(args::decimal)
        .ok_or_else(|| Error::invalid("malformed If-Match header"))?;
    Version::new(version).map(Some)
}

/// `If-None-Match` uses weak comparison (RFC 9110), so `W/"v1"` matches `"v1"`.
fn none_match(headers: &HeaderMap, etag: &str) -> bool {
    headers
        .get_all(header::IF_NONE_MATCH)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .any(|tag| tag == "*" || tag.strip_prefix("W/").unwrap_or(tag) == etag)
}

fn page_query(query: &str) -> Result<(Option<Limit>, Option<String>), Error> {
    let (mut limit, mut cursor) = (None, None);
    for (name, value) in form_urlencoded::parse(query.as_bytes()) {
        let repeated = match name.as_ref() {
            "limit" => limit.replace(value.into_owned()).is_some(),
            "cursor" => cursor.replace(value.into_owned()).is_some(),
            _ => false,
        };
        if repeated {
            return Err(Error::invalid(format!("{name} given more than once")));
        }
    }
    let limit = limit
        .map(|text| {
            let n = args::decimal(&text)
                .ok_or_else(|| Error::invalid("limit must be an integer from 1 to 100"))?;
            Limit::new(n)
        })
        .transpose()?;
    Ok((limit, cursor))
}

fn etag(artifact: &Artifact) -> String {
    format!("\"v{}\"", artifact.version)
}

fn json_response(status: StatusCode, body: &impl Serialize) -> Response {
    let bytes = serde_json::to_vec(body).expect("response types always serialize");
    let mut response = Response::new(Body::from(bytes));
    *response.status_mut() = status;
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        header::HeaderValue::from_static("application/json"),
    );
    response
}

fn with_etag(mut response: Response, etag: &str) -> Response {
    let value = etag.parse().expect("an etag is a valid header value");
    response.headers_mut().insert(header::ETAG, value);
    response
}

fn artifact_response(status: StatusCode, artifact: &Artifact) -> Response {
    with_etag(json_response(status, artifact), &etag(artifact))
}

fn conditional_response(headers: &HeaderMap, artifact: &Artifact) -> Response {
    let tag = etag(artifact);
    if none_match(headers, &tag) {
        let mut response = Response::new(Body::empty());
        *response.status_mut() = StatusCode::NOT_MODIFIED;
        return with_etag(response, &tag);
    }
    artifact_response(StatusCode::OK, artifact)
}

fn error_response(failure: Failure) -> Response {
    let (status, code, message, current) = match failure {
        Failure::Core(e) => {
            let status = match e {
                Error::InvalidRequest(_) => StatusCode::BAD_REQUEST,
                Error::TooLarge(_) => StatusCode::PAYLOAD_TOO_LARGE,
                Error::NotFound => StatusCode::NOT_FOUND,
                Error::VersionConflict { .. } => StatusCode::CONFLICT,
                Error::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
            };
            (status, e.code(), e.to_string(), e.current_version())
        }
        Failure::PreconditionFailed { current } => (
            StatusCode::PRECONDITION_FAILED,
            "precondition_failed",
            format!("If-Match does not match current version {current}"),
            Some(current),
        ),
        Failure::PreconditionRequired => (
            StatusCode::PRECONDITION_REQUIRED,
            "precondition_required",
            "If-Match header or expected_version is required".to_owned(),
            None,
        ),
    };
    let mut error = json!({"code": code, "message": message});
    if let Some(current) = current {
        error["current_version"] = current.into();
    }
    json_response(status, &json!({"error": error}))
}
