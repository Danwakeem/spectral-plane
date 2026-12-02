use std::env;
use std::error::Error;
use std::process::ExitCode;

use artifacts::core::Service;
use artifacts::storage::FsStorage;
use artifacts::{http, mcp};

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), Box<dyn Error>> {
    let mode = env::args().nth(1).unwrap_or_default();
    if mode != "http" && mode != "mcp" {
        return Err("usage: artifacts <http|mcp>".into());
    }
    let data_dir = env::var_os("DATA_DIR")
        .filter(|v| !v.is_empty())
        .ok_or("DATA_DIR must be set")?;
    let port: Option<u16> = if mode == "http" {
        let port = env::var("PORT").map_err(|_| "PORT must be set")?;
        Some(port.parse().map_err(|_| "PORT must be a port number")?)
    } else {
        None
    };
    let service = Service::new(FsStorage::open(data_dir)?)?;
    match port {
        Some(port) => tokio::runtime::Runtime::new()?.block_on(http::serve(service, port))?,
        None => mcp::serve(&service, std::io::stdin().lock(), std::io::stdout().lock())?,
    }
    Ok(())
}
