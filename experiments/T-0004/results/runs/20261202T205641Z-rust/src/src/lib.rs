//! Artifact service: a transport-free capability core, a storage interface with
//! a filesystem implementation, and two adapters (HTTP and MCP stdio).

pub mod capability;
pub mod http;
pub mod input;
pub mod mcp;
pub mod storage;
