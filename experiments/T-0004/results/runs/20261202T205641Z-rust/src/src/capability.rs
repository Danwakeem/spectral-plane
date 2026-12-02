//! The capability core: typed inputs and outputs, validation and rules.
//! Nothing here knows about HTTP or JSON-RPC.

use std::io;

use chrono::{SecondsFormat, Utc};
use hmac::{Hmac, KeyInit, Mac};
use serde::Serialize;
use sha2::Sha256;

use crate::storage::{Append, Storage, VersionMeta, VersionRecord};

pub const MAX_TITLE_CHARS: usize = 200;
pub const MAX_HTML_BYTES: usize = 1_048_576;
pub const DEFAULT_LIMIT: u64 = 20;
pub const MAX_LIMIT: u64 = 100;

#[derive(Debug)]
pub enum Error {
    InvalidRequest(String),
    TooLarge(String),
    NotFound,
    VersionConflict {
        current_version: u64,
    },
    /// A storage failure; not part of the capability contract.
    Internal(io::Error),
}

impl Error {
    pub fn invalid(message: impl Into<String>) -> Self {
        Error::InvalidRequest(message.into())
    }
}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Error::Internal(e)
    }
}

/// A trimmed, non-empty title of at most 200 code points.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Title(String);

impl Title {
    pub fn new(raw: &str) -> Result<Self, Error> {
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

/// A non-empty document of at most 1 MiB, kept byte-for-byte.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Html(String);

impl Html {
    pub fn new(raw: String) -> Result<Self, Error> {
        if raw.is_empty() {
            return Err(Error::invalid("html must not be empty"));
        }
        if raw.len() > MAX_HTML_BYTES {
            return Err(Error::TooLarge("html must be at most 1048576 bytes".into()));
        }
        Ok(Html(raw))
    }
}

/// A version number, at least 1.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Version(u64);

impl Version {
    pub fn new(n: u64) -> Option<Self> {
        (n >= 1).then_some(Version(n))
    }

    pub fn get(self) -> u64 {
        self.0
    }
}

/// A page size from 1 to 100.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limit(u64);

impl Limit {
    pub fn new(n: u64) -> Result<Self, Error> {
        if (1..=MAX_LIMIT).contains(&n) {
            Ok(Limit(n))
        } else {
            Err(Error::invalid("limit must be an integer from 1 to 100"))
        }
    }
}

impl Default for Limit {
    fn default() -> Self {
        Limit(DEFAULT_LIMIT)
    }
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

pub struct Service {
    storage: Box<dyn Storage>,
}

impl Service {
    pub fn new(storage: Box<dyn Storage>) -> Self {
        Service { storage }
    }

    pub fn publish_artifact(&self, title: Title, html: Html) -> Result<Artifact, Error> {
        // 128 random bits: unique and never reused for all practical purposes.
        let mut random = [0u8; 16];
        getrandom::fill(&mut random).map_err(io::Error::other)?;
        let id = to_hex(&random);
        let now = now();
        let record = VersionRecord {
            meta: VersionMeta {
                title: title.0,
                created_at: now.clone(),
                artifact_created_at: now,
            },
            html: html.0,
        };
        self.storage.create(&id, &record)?;
        Ok(artifact(id, 1, record))
    }

    pub fn get_artifact(&self, id: &str, version: Option<Version>) -> Result<Artifact, Error> {
        let version = match version {
            Some(v) => v.0,
            None => self.latest(id)?,
        };
        let record = self.storage.read(id, version)?.ok_or(Error::NotFound)?;
        Ok(artifact(id.to_owned(), version, record))
    }

    pub fn update_artifact(
        &self,
        id: &str,
        expected_version: Version,
        html: Html,
        title: Option<Title>,
    ) -> Result<Artifact, Error> {
        let expected = expected_version.0;
        let latest = self.latest(id)?;
        if latest != expected {
            return Err(Error::VersionConflict {
                current_version: latest,
            });
        }
        // Versions are immutable, so this stays valid until `append` rechecks.
        let previous = self
            .storage
            .read_meta(id, expected)?
            .ok_or(Error::NotFound)?;
        let record = VersionRecord {
            meta: VersionMeta {
                title: title.map_or(previous.title, |t| t.0),
                created_at: now(),
                artifact_created_at: previous.artifact_created_at,
            },
            html: html.0,
        };
        match self.storage.append(id, expected, &record)? {
            Append::Appended(version) => Ok(artifact(id.to_owned(), version, record)),
            Append::NotFound => Err(Error::NotFound),
            Append::Conflict { latest } => Err(Error::VersionConflict {
                current_version: latest,
            }),
        }
    }

    pub fn list_versions(
        &self,
        id: &str,
        limit: Option<Limit>,
        cursor: Option<&str>,
    ) -> Result<VersionPage, Error> {
        let limit = limit.unwrap_or_default().0;
        // The cursor is validated before the artifact is looked up.
        let after = match cursor {
            Some(cursor) => self.decode_cursor(id, cursor)?,
            None => 0,
        };
        let latest = self.latest(id)?;
        let end = latest.min(after.saturating_add(limit));
        let mut versions = Vec::new();
        for version in after.saturating_add(1)..=end {
            let meta = self
                .storage
                .read_meta(id, version)?
                .ok_or(Error::NotFound)?;
            versions.push(VersionSummary {
                version,
                title: meta.title,
                created_at: meta.created_at,
            });
        }
        Ok(VersionPage {
            id: id.to_owned(),
            versions,
            next_cursor: (end < latest).then(|| self.encode_cursor(id, end)),
        })
    }

    fn latest(&self, id: &str) -> Result<u64, Error> {
        self.storage.latest_version(id)?.ok_or(Error::NotFound)
    }

    /// `<last version returned>.<HMAC over artifact ID and that number>`
    fn encode_cursor(&self, id: &str, after: u64) -> String {
        let mut mac = Hmac::<Sha256>::new_from_slice(self.storage.cursor_key())
            .expect("HMAC accepts keys of any length");
        mac.update(id.as_bytes());
        mac.update(&[0]);
        mac.update(&after.to_be_bytes());
        format!("{after}.{}", to_hex(&mac.finalize().into_bytes()[..16]))
    }

    fn decode_cursor(&self, id: &str, cursor: &str) -> Result<u64, Error> {
        cursor
            .split_once('.')
            .and_then(|(after, _)| after.parse::<u64>().ok())
            .filter(|&after| self.encode_cursor(id, after) == cursor)
            .ok_or_else(|| Error::invalid("invalid cursor"))
    }
}

fn artifact(id: String, version: u64, record: VersionRecord) -> Artifact {
    Artifact {
        id,
        version,
        title: record.meta.title,
        html: record.html,
        created_at: record.meta.artifact_created_at,
        updated_at: record.meta.created_at,
    }
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
