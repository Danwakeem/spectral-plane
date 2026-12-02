use std::path::PathBuf;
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
        .map(PathBuf::from)
        .ok_or("DATA_DIR must be set")?;
    let storage = FsStorage::open(&data_dir)
        .map_err(|e| format!("cannot open DATA_DIR {}: {e}", data_dir.display()))?;
    let service =
        Service::new(Arc::new(storage)).map_err(|e| format!("cannot initialise service: {e}"))?;

    if mode == "mcp" {
        let stdin = std::io::stdin().lock();
        let stdout = std::io::stdout().lock();
        return mcp::serve(&service, stdin, stdout).map_err(|e| format!("mcp: {e}"));
    }

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .ok_or("PORT must be set to a port number")?;
    let runtime = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    runtime.block_on(async {
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", port))
            .await
            .map_err(|e| format!("cannot listen on 127.0.0.1:{port}: {e}"))?;
        eprintln!("artifacts: listening on 127.0.0.1:{port}");
        axum::serve(listener, http::router(service))
            .await
            .map_err(|e| e.to_string())
    })
}
