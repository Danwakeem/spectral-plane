//! The four capabilities and all business rules. Nothing here knows about HTTP
//! or JSON-RPC.

use std::io;
use std::sync::Arc;

use chrono::{SecondsFormat, Utc};
use hmac::{Hmac, KeyInit, Mac};
use serde::Serialize;
use sha2::Sha256;

use crate::storage::{AppendError, Storage, VersionMeta, VersionRecord, random_hex};

pub const MAX_TITLE_CHARS: usize = 200;
pub const MAX_HTML_BYTES: usize = 1_048_576;
pub const DEFAULT_LIMIT: u64 = 20;
pub const MAX_LIMIT: u64 = 100;

/// A caller-supplied field before validation.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Input<T> {
    #[default]
    Absent,
    /// Supplied, but not of the required type or form.
    Invalid,
    Given(T),
}

#[derive(Debug, Default)]
pub struct Publish {
    pub title: Input<String>,
    pub html: Input<String>,
}

#[derive(Debug, Default)]
pub struct Get {
    pub id: Input<String>,
    pub version: Input<u64>,
}

#[derive(Debug, Default)]
pub struct Update {
    pub id: Input<String>,
    pub expected_version: Input<u64>,
    pub html: Input<String>,
    pub title: Input<String>,
    /// Report an absent `expected_version` as `precondition_required` (after
    /// all other validation) instead of `invalid_request`.
    pub require_precondition: bool,
}

#[derive(Debug, Default)]
pub struct List {
    pub id: Input<String>,
    pub limit: Input<u64>,
    pub cursor: Input<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Artifact {
    pub id: String,
    pub version: u64,
    pub title: String,
    pub html: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VersionSummary {
    pub version: u64,
    pub title: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VersionPage {
    pub id: String,
    pub versions: Vec<VersionSummary>,
    pub next_cursor: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    InvalidRequest,
    TooLarge,
    NotFound,
    VersionConflict,
    PreconditionFailed,
    PreconditionRequired,
    /// Storage failure; not caused by the request.
    InternalError,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Error {
    pub code: Code,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current_version: Option<u64>,
}

impl Error {
    pub fn new(code: Code, message: impl Into<String>) -> Self {
        Error {
            code,
            message: message.into(),
            current_version: None,
        }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new(Code::InvalidRequest, message)
    }

    pub fn not_found() -> Self {
        Self::new(Code::NotFound, "not found")
    }

    fn conflict(current: u64) -> Self {
        Error {
            current_version: Some(current),
            ..Self::new(
                Code::VersionConflict,
                format!("the latest version is {current}"),
            )
        }
    }
}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        eprintln!("artifacts: storage error: {e}");
        Self::new(Code::InternalError, "storage failure")
    }
}

pub type Result<T> = std::result::Result<T, Error>;

pub struct Service {
    storage: Arc<dyn Storage>,
    cursor_key: [u8; 32],
}

impl Service {
    pub fn new(storage: Arc<dyn Storage>) -> io::Result<Self> {
        let cursor_key = storage.secret()?;
        Ok(Service {
            storage,
            cursor_key,
        })
    }

    pub fn publish_artifact(&self, input: Publish) -> Result<Artifact> {
        let title = valid_title(required(input.title, "title")?)?;
        let html = valid_html(input.html)?;
        let id = random_hex()?;
        let record = VersionRecord {
            meta: VersionMeta {
                title,
                created_at: now(),
            },
            html,
        };
        self.storage.create(&id, &record)?;
        let created_at = record.meta.created_at.clone();
        Ok(artifact(id, 1, created_at, record))
    }

    pub fn get_artifact(&self, input: Get) -> Result<Artifact> {
        let id = required(input.id, "id")?;
        let version = optional_positive(input.version, "version")?;
        let version = match version {
            Some(v) => v,
            None => self.latest(&id)?,
        };
        let record = self
            .storage
            .read(&id, version)?
            .ok_or_else(Error::not_found)?;
        let created_at = self.meta(&id, 1)?.created_at;
        Ok(artifact(id, version, created_at, record))
    }

    pub fn update_artifact(&self, input: Update) -> Result<Artifact> {
        let id = required(input.id, "id")?;
        let title = match input.title {
            Input::Absent => None,
            Input::Invalid => return Err(Error::invalid("title must be a string")),
            Input::Given(t) => Some(valid_title(t)?),
        };
        let html = valid_html(input.html)?;
        let expected = match optional_positive(input.expected_version, "expected_version")? {
            Some(v) => v,
            None if input.require_precondition => {
                return Err(Error::new(
                    Code::PreconditionRequired,
                    "an expected version is required",
                ));
            }
            None => return Err(Error::invalid("expected_version is required")),
        };

        let latest = self.latest(&id)?;
        if latest != expected {
            return Err(Error::conflict(latest));
        }
        // `expected` is the latest here; `append` re-checks that atomically.
        let title = match title {
            Some(t) => t,
            None => self.meta(&id, expected)?.title,
        };
        let created_at = self.meta(&id, 1)?.created_at;
        let record = VersionRecord {
            meta: VersionMeta {
                title,
                created_at: now(),
            },
            html,
        };
        match self.storage.append(&id, expected, &record) {
            Ok(()) => Ok(artifact(id, expected + 1, created_at, record)),
            Err(AppendError::NotFound) => Err(Error::not_found()),
            Err(AppendError::Conflict { current }) => Err(Error::conflict(current)),
            Err(AppendError::Io(e)) => Err(e.into()),
        }
    }

    pub fn list_versions(&self, input: List) -> Result<VersionPage> {
        let id = required(input.id, "id")?;
        let limit = match optional_positive(input.limit, "limit")? {
            None => DEFAULT_LIMIT,
            Some(n) if n <= MAX_LIMIT => n,
            Some(_) => return Err(Error::invalid("limit must be from 1 to 100")),
        };
        // `after` is the last version of the previous page.
        let after = match input.cursor {
            Input::Absent => 0,
            Input::Invalid => return Err(Error::invalid("invalid cursor")),
            Input::Given(c) => self
                .decode_cursor(&id, &c)
                .ok_or_else(|| Error::invalid("invalid cursor"))?,
        };

        let latest = self.latest(&id)?;
        let end = latest.min(after.saturating_add(limit));
        let mut versions = Vec::new();
        for version in after.saturating_add(1)..=end {
            let meta = self.meta(&id, version)?;
            versions.push(VersionSummary {
                version,
                title: meta.title,
                created_at: meta.created_at,
            });
        }
        let next_cursor = (end < latest).then(|| self.encode_cursor(&id, end));
        Ok(VersionPage {
            id,
            versions,
            next_cursor,
        })
    }

    fn latest(&self, id: &str) -> Result<u64> {
        self.storage
            .latest_version(id)?
            .ok_or_else(Error::not_found)
    }

    fn meta(&self, id: &str, version: u64) -> Result<VersionMeta> {
        self.storage
            .read_meta(id, version)?
            .ok_or_else(Error::not_found)
    }

    /// `<position>.<hex HMAC of id and position>`
    fn encode_cursor(&self, id: &str, after: u64) -> String {
        let mut mac = Hmac::<Sha256>::new_from_slice(&self.cursor_key)
            .expect("HMAC accepts keys of any length");
        mac.update(&after.to_be_bytes());
        mac.update(id.as_bytes());
        let tag: String = mac
            .finalize()
            .into_bytes()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        format!("{after}.{tag}")
    }

    fn decode_cursor(&self, id: &str, cursor: &str) -> Option<u64> {
        let after = cursor.split_once('.')?.0.parse().ok()?;
        // Only the exact string this service would have issued is accepted.
        let expected = self.encode_cursor(id, after);
        let same = expected.len() == cursor.len()
            && expected
                .bytes()
                .zip(cursor.bytes())
                .fold(0, |diff, (a, b)| diff | (a ^ b))
                == 0;
        same.then_some(after)
    }
}

fn artifact(id: String, version: u64, created_at: String, record: VersionRecord) -> Artifact {
    Artifact {
        id,
        version,
        title: record.meta.title,
        html: record.html,
        created_at,
        updated_at: record.meta.created_at,
    }
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn required(input: Input<String>, name: &str) -> Result<String> {
    match input {
        Input::Given(v) => Ok(v),
        Input::Absent => Err(Error::invalid(format!("{name} is required"))),
        Input::Invalid => Err(Error::invalid(format!("{name} must be a string"))),
    }
}

fn optional_positive(input: Input<u64>, name: &str) -> Result<Option<u64>> {
    match input {
        Input::Absent => Ok(None),
        Input::Given(v) if v >= 1 => Ok(Some(v)),
        _ => Err(Error::invalid(format!("{name} must be a positive integer"))),
    }
}

fn valid_title(title: String) -> Result<String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(Error::invalid("title must not be empty"));
    }
    if trimmed.chars().count() > MAX_TITLE_CHARS {
        return Err(Error::invalid("title must be at most 200 characters"));
    }
    Ok(trimmed.to_string())
}

fn valid_html(input: Input<String>) -> Result<String> {
    let html = required(input, "html")?;
    if html.is_empty() {
        return Err(Error::invalid("html must not be empty"));
    }
    if html.len() > MAX_HTML_BYTES {
        return Err(Error::new(
            Code::TooLarge,
            "html must be at most 1048576 bytes",
        ));
    }
    Ok(html)
}
