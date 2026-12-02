use std::process::ExitCode;
use std::sync::Arc;

use artifacts::capability::Service;
use artifacts::storage::FsStorage;
use artifacts::{http, mcp};

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("artifacts: {message}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), String> {
    let mode = std::env::args().nth(1).unwrap_or_default();
    if mode != "http" && mode != "mcp" {
        return Err("usage: artifacts <http|mcp>".into());
    }
    let data_dir = std::env::var_os("DATA_DIR")
        .filter(|v| !v.is_empty())
        .ok_or("DATA_DIR is not set")?;
    let storage = FsStorage::open(data_dir).map_err(|e| format!("cannot open DATA_DIR: {e}"))?;
    let service = Arc::new(Service::new(Box::new(storage)));

    if mode == "mcp" {
        return mcp::serve(&service, std::io::stdin().lock(), std::io::stdout().lock())
            .map_err(|e| format!("mcp: {e}"));
    }

    let port: u16 = std::env::var("PORT")
        .map_err(|_| "PORT is not set")?
        .parse()
        .map_err(|_| "PORT is not a valid port number")?;
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|e| format!("runtime: {e}"))?
        .block_on(http::serve(service, port))
        .map_err(|e| format!("http: {e}"))
}
