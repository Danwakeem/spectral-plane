#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use artifacts::capability::Service;
use artifacts::storage::{FsStorage, random_hex};

pub struct TempDir(PathBuf);

impl TempDir {
    pub fn new() -> Self {
        let path = std::env::temp_dir().join(format!("artifacts-test-{}", random_hex().unwrap()));
        std::fs::create_dir_all(&path).unwrap();
        TempDir(path)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn service(dir: &Path) -> Service {
    Service::new(Arc::new(FsStorage::open(dir).unwrap())).unwrap()
}
