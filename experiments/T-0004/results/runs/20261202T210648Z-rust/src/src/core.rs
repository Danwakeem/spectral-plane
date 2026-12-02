//! The capability core: typed inputs and outputs, validation and business rules.
//! Nothing here knows about HTTP or JSON-RPC.

use std::fmt;
use std::io;
use std::time::SystemTime;

use serde::Serialize;

use crate::storage::{AppendOutcome, Storage, VersionMeta, VersionRecord};

pub const MAX_TITLE_CHARS: usize = 200;
pub const MAX_HTML_BYTES: usize = 1_048_576;
pub const DEFAULT_LIMIT: u64 = 20;
pub const MAX_LIMIT: u64 = 100;

#[derive(Debug)]
pub enum Error {
    InvalidRequest(String),
    TooLarge(String),
    NotFound,
    VersionConflict { current: u64 },
    Internal(io::Error),
}

impl Error {
    pub fn invalid(message: impl Into<String>) -> Self {
        Error::InvalidRequest(message.into())
    }

    pub fn code(&self) -> &'static str {
        match self {
            Error::InvalidRequest(_) => "invalid_request",
            Error::TooLarge(_) => "too_large",
            Error::NotFound => "not_found",
            Error::VersionConflict { .. } => "version_conflict",
            Error::Internal(_) => "internal_error",
        }
    }

    pub fn current_version(&self) -> Option<u64> {
        match self {
            Error::VersionConflict { current } => Some(*current),
            _ => None,
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::InvalidRequest(m) | Error::TooLarge(m) => f.write_str(m),
            Error::NotFound => f.write_str("not found"),
            Error::VersionConflict { current } => {
                write!(
                    f,
                    "expected version does not match current version {current}"
                )
            }
            // Details (paths and so on) are logged, not shown to clients.
            Error::Internal(_) => f.write_str("internal error"),
        }
    }
}

impl std::error::Error for Error {}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        eprintln!("storage error: {e}");
        Error::Internal(e)
    }
}

pub type Result<T> = std::result::Result<T, Error>;

/// A trimmed, non-empty title of at most [`MAX_TITLE_CHARS`] code points.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Title(String);

impl Title {
    pub fn new(raw: &str) -> Result<Self> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(Error::invalid("title must not be empty"));
        }
        if trimmed.chars().count() > MAX_TITLE_CHARS {
            return Err(Error::invalid("title must be at most 200 characters"));
        }
        Ok(Title(trimmed.to_owned()))
    }
}

/// A non-empty document of at most [`MAX_HTML_BYTES`] bytes, kept unchanged.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Html(String);

impl Html {
    pub fn new(raw: String) -> Result<Self> {
        if raw.is_empty() {
            return Err(Error::invalid("html must not be empty"));
        }
        if raw.len() > MAX_HTML_BYTES {
            return Err(Error::TooLarge("html must be at most 1048576 bytes".into()));
        }
        Ok(Html(raw))
    }
}

/// A version number, always at least 1.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Version(u64);

impl Version {
    pub fn new(n: u64) -> Result<Self> {
        if n == 0 {
            return Err(Error::invalid("version must be an integer of at least 1"));
        }
        Ok(Version(n))
    }

    pub fn get(self) -> u64 {
        self.0
    }
}

/// A page size from 1 to [`MAX_LIMIT`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limit(u64);

impl Limit {
    pub fn new(n: u64) -> Result<Self> {
        if !(1..=MAX_LIMIT).contains(&n) {
            return Err(Error::invalid("limit must be an integer from 1 to 100"));
        }
        Ok(Limit(n))
    }
}

impl Default for Limit {
    fn default() -> Self {
        Limit(DEFAULT_LIMIT)
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Artifact {
    pub id: String,
    pub version: u64,
    pub title: String,
    pub html: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct VersionSummary {
    pub version: u64,
    pub title: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct VersionPage {
    pub id: String,
    pub versions: Vec<VersionSummary>,
    pub next_cursor: Option<String>,
}

pub struct Service<S> {
    storage: S,
    cursor_key: [u8; 32],
}

impl<S: Storage> Service<S> {
    pub fn new(storage: S) -> io::Result<Self> {
        let cursor_key = storage.secret()?;
        Ok(Service {
            storage,
            cursor_key,
        })
    }

    pub fn publish_artifact(&self, title: Title, html: Html) -> Result<Artifact> {
        let now = timestamp();
        let record = VersionRecord {
            meta: VersionMeta {
                title: title.0,
                created_at: now.clone(),
            },
            html: html.0,
        };
        // A collision of 128 random bits is not expected; retry regardless.
        for _ in 0..4 {
            let id = new_id()?;
            if self.storage.create(&id, &record)? {
                return Ok(artifact(id, 1, now, record));
            }
        }
        Err(io::Error::other("could not allocate a unique id").into())
    }

    pub fn get_artifact(&self, id: &str, version: Option<Version>) -> Result<Artifact> {
        let latest = self.latest(id)?;
        let version = version.map_or(latest, Version::get);
        if version > latest {
            return Err(Error::NotFound);
        }
        let record = self.storage.read(id, version)?;
        let created_at = if version == 1 {
            record.meta.created_at.clone()
        } else {
            self.storage.read_meta(id, 1)?.created_at
        };
        Ok(artifact(id.to_owned(), version, created_at, record))
    }

    pub fn update_artifact(
        &self,
        id: &str,
        expected_version: Version,
        html: Html,
        title: Option<Title>,
    ) -> Result<Artifact> {
        let expected = expected_version.get();
        let current = self.latest(id)?;
        if current != expected {
            return Err(Error::VersionConflict { current });
        }
        // Versions are immutable, so what is read here stays valid; the append
        // below re-checks atomically that `expected` is still the latest.
        let title = match title {
            Some(t) => t.0,
            None => self.storage.read_meta(id, expected)?.title,
        };
        let created_at = self.storage.read_meta(id, 1)?.created_at;
        let record = VersionRecord {
            meta: VersionMeta {
                title,
                created_at: timestamp(),
            },
            html: html.0,
        };
        match self.storage.append(id, expected, &record)? {
            AppendOutcome::Appended => {
                Ok(artifact(id.to_owned(), expected + 1, created_at, record))
            }
            AppendOutcome::Conflict { current } => Err(Error::VersionConflict { current }),
            AppendOutcome::NotFound => Err(Error::NotFound),
        }
    }

    pub fn list_versions(
        &self,
        id: &str,
        limit: Option<Limit>,
        cursor: Option<&str>,
    ) -> Result<VersionPage> {
        let after = match cursor {
            Some(c) => self.decode_cursor(id, c)?,
            None => 0,
        };
        let latest = self.latest(id)?;
        let end = latest.min(after.saturating_add(limit.unwrap_or_default().0));
        let versions = (after.saturating_add(1)..=end)
            .map(|version| {
                let meta = self.storage.read_meta(id, version)?;
                Ok(VersionSummary {
                    version,
                    title: meta.title,
                    created_at: meta.created_at,
                })
            })
            .collect::<Result<Vec<_>>>()?;
        Ok(VersionPage {
            id: id.to_owned(),
            versions,
            next_cursor: (end < latest).then(|| self.encode_cursor(id, end)),
        })
    }

    fn latest(&self, id: &str) -> Result<u64> {
        self.storage.latest_version(id)?.ok_or(Error::NotFound)
    }

    /// `<last version seen>.<MAC over artifact id and that version>`.
    fn encode_cursor(&self, id: &str, after: u64) -> String {
        let mac = blake3::keyed_hash(&self.cursor_key, format!("{id}\0{after}").as_bytes());
        format!("{after}.{}", &mac.to_hex()[..32])
    }

    fn decode_cursor(&self, id: &str, cursor: &str) -> Result<u64> {
        cursor
            .split_once('.')
            .and_then(|(after, _)| after.parse::<u64>().ok())
            .filter(|&after| self.encode_cursor(id, after) == cursor)
            .ok_or_else(|| Error::invalid("invalid cursor"))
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

fn timestamp() -> String {
    humantime::format_rfc3339_seconds(SystemTime::now()).to_string()
}

/// 32 lowercase hex digits. Lowercase only, so that ids stay distinct on
/// case-insensitive filesystems.
fn new_id() -> io::Result<String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| io::Error::other(e.to_string()))?;
    Ok(format!("{:032x}", u128::from_be_bytes(bytes)))
}
