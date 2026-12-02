//! Storage interface and its durable filesystem implementation.
//!
//! Layout under the data directory:
//!
//! ```text
//! cursor.key              secret used to authenticate pagination cursors
//! tmp/                    in-progress writes (discarded on startup)
//! artifacts/<id>/<n>      version n: one line of JSON metadata, then the raw HTML
//! ```
//!
//! Every file or artifact directory is completely written under `tmp/` and then
//! renamed into place, so a killed process never leaves a partial version.
//! There is deliberately no fsync (power-loss protection is not required).

use std::collections::hash_map::DefaultHasher;
use std::fs::{self, File};
use std::hash::{Hash, Hasher};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};

/// Everything about a version except its HTML.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VersionMeta {
    pub title: String,
    /// When this version was created.
    pub created_at: String,
    /// When version 1 of the artifact was created.
    pub artifact_created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionRecord {
    pub meta: VersionMeta,
    pub html: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Append {
    Appended(u64),
    NotFound,
    Conflict { latest: u64 },
}

/// Versions of an artifact are numbered contiguously from 1 and never change.
pub trait Storage: Send + Sync {
    /// Stores version 1 of a new artifact. Fails if the ID is already in use.
    fn create(&self, id: &str, record: &VersionRecord) -> io::Result<()>;
    /// Latest version number, or `None` if the artifact does not exist.
    fn latest_version(&self, id: &str) -> io::Result<Option<u64>>;
    fn read(&self, id: &str, version: u64) -> io::Result<Option<VersionRecord>>;
    fn read_meta(&self, id: &str, version: u64) -> io::Result<Option<VersionMeta>>;
    /// Atomically appends version `expected + 1` if `expected` is the latest.
    fn append(&self, id: &str, expected: u64, record: &VersionRecord) -> io::Result<Append>;
    /// A secret that is stable across restarts.
    fn cursor_key(&self) -> &[u8];
}

const LOCK_STRIPES: usize = 64;
const KEY_LEN: usize = 32;

pub struct FsStorage {
    artifacts: PathBuf,
    tmp: PathBuf,
    key: Vec<u8>,
    locks: [Mutex<()>; LOCK_STRIPES],
    next_tmp: AtomicU64,
}

impl FsStorage {
    pub fn open(root: impl AsRef<Path>) -> io::Result<Self> {
        let root = root.as_ref();
        let artifacts = root.join("artifacts");
        let tmp = root.join("tmp");
        fs::create_dir_all(&artifacts)?;
        // Leftovers of writes interrupted by a crash were never acknowledged.
        match fs::remove_dir_all(&tmp) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
        fs::create_dir_all(&tmp)?;

        let key_path = root.join("cursor.key");
        let key = match fs::read(&key_path) {
            Ok(key) if key.len() == KEY_LEN => key,
            Ok(_) => return Err(corrupt("cursor.key has the wrong length")),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                let mut key = vec![0; KEY_LEN];
                getrandom::fill(&mut key).map_err(io::Error::other)?;
                let staged = tmp.join("cursor.key");
                fs::write(&staged, &key)?;
                fs::rename(&staged, &key_path)?;
                key
            }
            Err(e) => return Err(e),
        };

        Ok(Self {
            artifacts,
            tmp,
            key,
            locks: std::array::from_fn(|_| Mutex::new(())),
            next_tmp: AtomicU64::new(0),
        })
    }

    /// Only IDs made of safe characters ever reach the filesystem. Uppercase is
    /// refused so that case-insensitive filesystems cannot alias two IDs.
    fn dir(&self, id: &str) -> Option<PathBuf> {
        let safe = !id.is_empty()
            && id.len() <= 64
            && id
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
        safe.then(|| self.artifacts.join(id))
    }

    fn tmp_path(&self) -> PathBuf {
        let n = self.next_tmp.fetch_add(1, Ordering::Relaxed);
        self.tmp.join(format!("{}-{n}", std::process::id()))
    }

    fn lock(&self, id: &str) -> std::sync::MutexGuard<'_, ()> {
        let mut hasher = DefaultHasher::new();
        id.hash(&mut hasher);
        // The mutex guards no in-memory state, so poisoning is harmless.
        self.locks[hasher.finish() as usize % LOCK_STRIPES]
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn open_version(&self, id: &str, version: u64) -> io::Result<Option<BufReader<File>>> {
        let Some(dir) = self.dir(id) else {
            return Ok(None);
        };
        match File::open(dir.join(version.to_string())) {
            Ok(file) => Ok(Some(BufReader::new(file))),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }
}

fn corrupt(message: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message.into())
}

fn write_version(path: &Path, record: &VersionRecord) -> io::Result<()> {
    let mut file = File::create_new(path)?;
    // Compact JSON escapes newlines, so the header is exactly one line.
    let mut header = serde_json::to_vec(&record.meta)?;
    header.push(b'\n');
    file.write_all(&header)?;
    file.write_all(record.html.as_bytes())
}

fn read_header(reader: &mut impl BufRead) -> io::Result<VersionMeta> {
    let mut line = Vec::new();
    reader.read_until(b'\n', &mut line)?;
    if line.pop() != Some(b'\n') {
        return Err(corrupt("version file has no header"));
    }
    Ok(serde_json::from_slice(&line)?)
}

impl Storage for FsStorage {
    fn create(&self, id: &str, record: &VersionRecord) -> io::Result<()> {
        let target = self.dir(id).ok_or_else(|| corrupt("unsafe artifact id"))?;
        let _guard = self.lock(id);
        if target.try_exists()? {
            return Err(io::Error::new(
                io::ErrorKind::AlreadyExists,
                "artifact id already in use",
            ));
        }
        let staged = self.tmp_path();
        fs::create_dir(&staged)?;
        let result =
            write_version(&staged.join("1"), record).and_then(|()| fs::rename(&staged, &target));
        if result.is_err() {
            let _ = fs::remove_dir_all(&staged);
        }
        result
    }

    fn latest_version(&self, id: &str) -> io::Result<Option<u64>> {
        let Some(dir) = self.dir(id) else {
            return Ok(None);
        };
        let exists = |n: u64| dir.join(n.to_string()).try_exists();
        if !exists(1)? {
            return Ok(None);
        }
        // Versions are contiguous: gallop to an upper bound, then bisect.
        let (mut low, mut high) = (1u64, 2u64);
        while exists(high)? {
            low = high;
            high *= 2;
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
        let Some(mut reader) = self.open_version(id, version)? else {
            return Ok(None);
        };
        let meta = read_header(&mut reader)?;
        let mut html = String::new();
        reader.read_to_string(&mut html)?;
        Ok(Some(VersionRecord { meta, html }))
    }

    fn read_meta(&self, id: &str, version: u64) -> io::Result<Option<VersionMeta>> {
        match self.open_version(id, version)? {
            Some(mut reader) => read_header(&mut reader).map(Some),
            None => Ok(None),
        }
    }

    fn append(&self, id: &str, expected: u64, record: &VersionRecord) -> io::Result<Append> {
        let _guard = self.lock(id);
        let Some(latest) = self.latest_version(id)? else {
            return Ok(Append::NotFound);
        };
        if latest != expected {
            return Ok(Append::Conflict { latest });
        }
        let Some(dir) = self.dir(id) else {
            return Ok(Append::NotFound);
        };
        let next = latest + 1;
        let staged = self.tmp_path();
        let result = write_version(&staged, record)
            .and_then(|()| fs::rename(&staged, dir.join(next.to_string())));
        if result.is_err() {
            let _ = fs::remove_file(&staged);
        }
        result.map(|()| Append::Appended(next))
    }

    fn cursor_key(&self) -> &[u8] {
        &self.key
    }
}
