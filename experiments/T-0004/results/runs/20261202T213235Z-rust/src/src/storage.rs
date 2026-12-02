//! Storage interface and its durable filesystem implementation.
//!
//! Layout under `DATA_DIR`:
//!
//! ```text
//! artifacts/<id>/<version>   one JSON header line, then the raw HTML bytes
//! tmp/                       files being written; emptied on startup
//! cursor.key                 secret used to authenticate cursors
//! ```
//!
//! Everything is written completely in `tmp/` and then renamed into place, so a
//! process killed at any moment leaves either the whole record or none of it.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VersionMeta {
    pub title: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionRecord {
    pub meta: VersionMeta,
    pub html: String,
}

#[derive(Debug)]
pub enum AppendError {
    /// The artifact does not exist.
    NotFound,
    /// The latest version is not the expected one.
    Conflict {
        current: u64,
    },
    Io(io::Error),
}

impl From<io::Error> for AppendError {
    fn from(e: io::Error) -> Self {
        AppendError::Io(e)
    }
}

/// Versions of an artifact are numbered contiguously from 1 and never change.
/// Implementations must be safe to call from many threads.
pub trait Storage: Send + Sync {
    /// Stores version 1 of a new artifact. Fails if the ID is already in use.
    fn create(&self, id: &str, record: &VersionRecord) -> io::Result<()>;
    /// The latest version number, or `None` if the artifact does not exist.
    fn latest_version(&self, id: &str) -> io::Result<Option<u64>>;
    fn read(&self, id: &str, version: u64) -> io::Result<Option<VersionRecord>>;
    fn read_meta(&self, id: &str, version: u64) -> io::Result<Option<VersionMeta>>;
    /// Atomically stores version `expected + 1` if the latest is `expected`.
    fn append(&self, id: &str, expected: u64, record: &VersionRecord) -> Result<(), AppendError>;
    /// A secret that stays the same for the lifetime of the stored data.
    fn secret(&self) -> io::Result<[u8; 32]>;
}

const LOCK_STRIPES: usize = 64;

pub struct FsStorage {
    root: PathBuf,
    locks: Vec<Mutex<()>>,
}

impl FsStorage {
    pub fn open(root: &Path) -> io::Result<Self> {
        fs::create_dir_all(root.join("artifacts"))?;
        let tmp = root.join("tmp");
        // Anything left here was never acknowledged.
        match fs::remove_dir_all(&tmp) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
        fs::create_dir_all(&tmp)?;
        Ok(FsStorage {
            root: root.to_path_buf(),
            locks: (0..LOCK_STRIPES).map(|_| Mutex::new(())).collect(),
        })
    }

    /// The directory of an artifact. Returns `None` for anything that is not an
    /// ID in the stored form: this blocks path traversal, and stops
    /// case-insensitive filesystems from matching an ID that differs in case.
    fn artifact_dir(&self, id: &str) -> Option<PathBuf> {
        let safe = (8..=64).contains(&id.len())
            && id
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
        safe.then(|| self.root.join("artifacts").join(id))
    }

    fn version_path(&self, id: &str, version: u64) -> Option<PathBuf> {
        Some(self.artifact_dir(id)?.join(version.to_string()))
    }

    fn lock(&self, id: &str) -> MutexGuard<'_, ()> {
        let mut hasher = DefaultHasher::new();
        id.hash(&mut hasher);
        let stripe = (hasher.finish() % LOCK_STRIPES as u64) as usize;
        // The lock protects no in-memory state, so poisoning is harmless.
        self.locks[stripe].lock().unwrap_or_else(|e| e.into_inner())
    }

    fn tmp_path(&self) -> io::Result<PathBuf> {
        Ok(self.root.join("tmp").join(random_hex()?))
    }

    fn write_record(path: &Path, record: &VersionRecord) -> io::Result<()> {
        let mut header = serde_json::to_vec(&record.meta)?;
        header.push(b'\n');
        let mut file = fs::File::create_new(path)?;
        file.write_all(&header)?;
        file.write_all(record.html.as_bytes())
    }

    fn open_record(
        &self,
        id: &str,
        version: u64,
    ) -> io::Result<Option<(VersionMeta, BufReader<fs::File>)>> {
        let Some(path) = self.version_path(id, version) else {
            return Ok(None);
        };
        let file = match fs::File::open(path) {
            Ok(file) => file,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e),
        };
        let mut reader = BufReader::new(file);
        let mut header = Vec::new();
        reader.read_until(b'\n', &mut header)?;
        let meta = serde_json::from_slice(&header)?;
        Ok(Some((meta, reader)))
    }
}

/// 128 random bits as 32 lowercase hex digits.
pub fn random_hex() -> io::Result<String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(io::Error::other)?;
    Ok(format!("{:032x}", u128::from_be_bytes(bytes)))
}

impl Storage for FsStorage {
    fn create(&self, id: &str, record: &VersionRecord) -> io::Result<()> {
        let dir = self
            .artifact_dir(id)
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "invalid id"))?;
        let staging = self.tmp_path()?;
        fs::create_dir(&staging)?;
        Self::write_record(&staging.join("1"), record)?;
        let _guard = self.lock(id);
        // Renaming onto an existing non-empty directory fails, so an ID can
        // never be overwritten.
        fs::rename(&staging, dir)
    }

    fn latest_version(&self, id: &str) -> io::Result<Option<u64>> {
        let Some(dir) = self.artifact_dir(id) else {
            return Ok(None);
        };
        let exists = |v: u64| dir.join(v.to_string()).try_exists();
        if !exists(1)? {
            return Ok(None);
        }
        // Versions are contiguous: probe exponentially, then binary search.
        let (mut low, mut high) = (1u64, 2u64);
        while exists(high)? {
            low = high;
            high = high.saturating_mul(2);
        }
        while high - low > 1 {
            let mid = low + (high - low) / 2;
            if exists(mid)? {
                low = mid;
            } else {
                high = mid;
            }
        }
        Ok(Some(low))
    }

    fn read(&self, id: &str, version: u64) -> io::Result<Option<VersionRecord>> {
        let Some((meta, mut reader)) = self.open_record(id, version)? else {
            return Ok(None);
        };
        let mut html = String::new();
        reader.read_to_string(&mut html)?;
        Ok(Some(VersionRecord { meta, html }))
    }

    fn read_meta(&self, id: &str, version: u64) -> io::Result<Option<VersionMeta>> {
        Ok(self.open_record(id, version)?.map(|(meta, _)| meta))
    }

    fn append(&self, id: &str, expected: u64, record: &VersionRecord) -> Result<(), AppendError> {
        let staging = self.tmp_path()?;
        Self::write_record(&staging, record)?;
        let result = {
            let _guard = self.lock(id);
            match self.latest_version(id)? {
                None => Err(AppendError::NotFound),
                Some(current) if current != expected => Err(AppendError::Conflict { current }),
                Some(current) => {
                    let target = self
                        .version_path(id, current + 1)
                        .ok_or(AppendError::NotFound)?;
                    fs::rename(&staging, target).map_err(AppendError::Io)
                }
            }
        };
        if result.is_err() {
            let _ = fs::remove_file(&staging);
        }
        result
    }

    fn secret(&self) -> io::Result<[u8; 32]> {
        let path = self.root.join("cursor.key");
        match fs::read(&path) {
            Ok(bytes) => bytes
                .try_into()
                .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "cursor.key is corrupt")),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                let mut key = [0u8; 32];
                getrandom::fill(&mut key).map_err(io::Error::other)?;
                let staging = self.tmp_path()?;
                fs::write(&staging, key)?;
                fs::rename(staging, path)?;
                Ok(key)
            }
            Err(e) => Err(e),
        }
    }
}
