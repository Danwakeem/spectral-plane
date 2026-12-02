//! Artifact service: a transport-free capability core, a storage interface with a
//! filesystem implementation, and two adapters (HTTP and MCP stdio).

pub mod args;
pub mod core;
pub mod http;
pub mod mcp;
pub mod storage;
