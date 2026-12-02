//! Storage interface and its durable filesystem implementation.
//!
//! Layout under the data directory:
//!
//! ```text
//! cursor.key            32 random bytes
//! artifacts/<id>/<n>    one immutable file per version: a JSON header line, then the raw html
//! tmp/                  staging; anything here is an unacknowledged write
//! ```
//!
//! Every file or directory is fully written in `tmp/` and then renamed into place,
//! so a killed process never leaves a partial version visible.

use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionMeta {
    pub title: String,
    pub created_at: String,
}

#[derive(Debug, Clone)]
pub struct VersionRecord {
    pub meta: VersionMeta,
    pub html: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum AppendOutcome {
    Appended,
    Conflict { current: u64 },
    NotFound,
}

/// Versions of an artifact are numbered contiguously from 1 and never change.
pub trait Storage: Send + Sync {
    /// A random secret that stays the same for the lifetime of the data.
    fn secret(&self) -> io::Result<[u8; 32]>;
    /// Stores version 1 of a new artifact. Returns `false` if the id is taken.
    fn create(&self, id: &str, record: &VersionRecord) -> io::Result<bool>;
    /// `None` if there is no such artifact (including malformed ids).
    fn latest_version(&self, id: &str) -> io::Result<Option<u64>>;
    /// Reads a version that is known to exist.
    fn read(&self, id: &str, version: u64) -> io::Result<VersionRecord>;
    /// Reads the metadata of a version that is known to exist.
    fn read_meta(&self, id: &str, version: u64) -> io::Result<VersionMeta>;
    /// Atomically stores version `expected_latest + 1`, only if the latest
    /// version is still `expected_latest`.
    fn append(
        &self,
        id: &str,
        expected_latest: u64,
        record: &VersionRecord,
    ) -> io::Result<AppendOutcome>;
}

pub struct FsStorage {
    root: PathBuf,
    commit: Mutex<()>,
    staged: AtomicU64,
}

impl FsStorage {
    pub fn open(root: impl Into<PathBuf>) -> io::Result<Self> {
        let root = root.into();
        fs::create_dir_all(root.join("artifacts"))?;
        // Leftovers of interrupted writes. Only one process uses the directory.
        match fs::remove_dir_all(root.join("tmp")) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
        fs::create_dir_all(root.join("tmp"))?;
        Ok(FsStorage {
            root,
            commit: Mutex::new(()),
            staged: AtomicU64::new(0),
        })
    }

    /// The directory of an artifact, or `None` if the id cannot be one of ours.
    /// This also keeps client-supplied ids from escaping the data directory.
    fn artifact_dir(&self, id: &str) -> Option<PathBuf> {
        let well_formed = (8..=64).contains(&id.len())
            && id
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
        well_formed.then(|| self.root.join("artifacts").join(id))
    }

    fn existing_dir(&self, id: &str) -> io::Result<PathBuf> {
        self.artifact_dir(id)
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
    }

    fn staging_path(&self) -> PathBuf {
        let n = self.staged.fetch_add(1, Ordering::Relaxed);
        self.root
            .join("tmp")
            .join(format!("{}-{n}", std::process::id()))
    }
}

fn write_record(path: &Path, record: &VersionRecord) -> io::Result<()> {
    let mut header = serde_json::to_vec(&record.meta)?;
    header.push(b'\n');
    let mut file = fs::File::create_new(path)?;
    file.write_all(&header)?;
    file.write_all(record.html.as_bytes())
}

fn read_header(reader: &mut impl BufRead) -> io::Result<VersionMeta> {
    let mut line = Vec::new();
    reader.read_until(b'\n', &mut line)?;
    Ok(serde_json::from_slice(&line)?)
}

/// Versions are contiguous, so the latest is found in O(log n) lookups.
fn find_latest(dir: &Path) -> io::Result<Option<u64>> {
    let exists = |n: u64| dir.join(n.to_string()).try_exists();
    if !exists(1)? {
        return Ok(None);
    }
    let (mut low, mut high) = (1, 2);
    while exists(high)? {
        low = high;
        high *= 2;
    }
    // `low` exists, `high` does not.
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

impl Storage for FsStorage {
    fn secret(&self) -> io::Result<[u8; 32]> {
        let path = self.root.join("cursor.key");
        match fs::read(&path) {
            Ok(bytes) => bytes
                .try_into()
                .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "corrupt cursor.key")),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                let mut key = [0u8; 32];
                getrandom::fill(&mut key).map_err(|e| io::Error::other(e.to_string()))?;
                let staged = self.staging_path();
                fs::write(&staged, key)?;
                fs::rename(&staged, &path)?;
                Ok(key)
            }
            Err(e) => Err(e),
        }
    }

    fn create(&self, id: &str, record: &VersionRecord) -> io::Result<bool> {
        let target = self
            .artifact_dir(id)
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "malformed id"))?;
        let staged = self.staging_path();
        fs::create_dir(&staged)?;
        let result = write_record(&staged.join("1"), record).and_then(|()| {
            let _guard = self.commit.lock().unwrap_or_else(|e| e.into_inner());
            if target.try_exists()? {
                return Ok(false);
            }
            fs::rename(&staged, &target)?;
            Ok(true)
        });
        if !matches!(result, Ok(true)) {
            let _ = fs::remove_dir_all(&staged);
        }
        result
    }

    fn latest_version(&self, id: &str) -> io::Result<Option<u64>> {
        match self.artifact_dir(id) {
            Some(dir) => find_latest(&dir),
            None => Ok(None),
        }
    }

    fn read(&self, id: &str, version: u64) -> io::Result<VersionRecord> {
        let path = self.existing_dir(id)?.join(version.to_string());
        let mut reader = BufReader::new(fs::File::open(path)?);
        let meta = read_header(&mut reader)?;
        let mut html = String::new();
        reader.read_to_string(&mut html)?;
        Ok(VersionRecord { meta, html })
    }

    fn read_meta(&self, id: &str, version: u64) -> io::Result<VersionMeta> {
        let path = self.existing_dir(id)?.join(version.to_string());
        read_header(&mut BufReader::new(fs::File::open(path)?))
    }

    fn append(
        &self,
        id: &str,
        expected_latest: u64,
        record: &VersionRecord,
    ) -> io::Result<AppendOutcome> {
        let Some(dir) = self.artifact_dir(id) else {
            return Ok(AppendOutcome::NotFound);
        };
        let staged = self.staging_path();
        let result = write_record(&staged, record).and_then(|()| {
            // Check and rename under one lock: the compare-and-swap.
            let _guard = self.commit.lock().unwrap_or_else(|e| e.into_inner());
            match find_latest(&dir)? {
                None => Ok(AppendOutcome::NotFound),
                Some(current) if current != expected_latest => {
                    Ok(AppendOutcome::Conflict { current })
                }
                Some(current) => {
                    fs::rename(&staged, dir.join((current + 1).to_string()))?;
                    Ok(AppendOutcome::Appended)
                }
            }
        });
        if !matches!(result, Ok(AppendOutcome::Appended)) {
            let _ = fs::remove_file(&staged);
        }
        result
    }
}
