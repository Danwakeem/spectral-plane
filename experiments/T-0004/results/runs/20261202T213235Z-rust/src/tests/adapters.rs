//! End-to-end tests of the binary over HTTP and MCP.

mod common;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

use common::TempDir;
use serde_json::{Value, json};

const BIN: &str = env!("CARGO_BIN_EXE_artifacts");

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(dir: &Path) -> Server {
        let port = TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let child = Command::new(BIN)
            .arg("http")
            .env("DATA_DIR", dir)
            .env("PORT", port.to_string())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let server = Server { child, port };
        for _ in 0..500 {
            if TcpStream::connect(("127.0.0.1", port)).is_ok() {
                return server;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        panic!("server did not start");
    }

    fn request(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Reply {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        let mut head = format!(
            "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\
             Content-Length: {}\r\n",
            body.len()
        );
        for (name, value) in headers {
            head.push_str(&format!("{name}: {value}\r\n"));
        }
        head.push_str("\r\n");
        stream.write_all(head.as_bytes()).unwrap();
        stream.write_all(body.as_bytes()).unwrap();
        let mut raw = String::new();
        stream.read_to_string(&mut raw).unwrap();
        let (head, body) = raw.split_once("\r\n\r\n").unwrap();
        Reply {
            status: head[9..12].parse().unwrap(),
            head: head.to_ascii_lowercase(),
            body: body.to_string(),
        }
    }

    fn get(&self, path: &str) -> Reply {
        self.request("GET", path, &[], "")
    }
}

impl Drop for Server {
    /// `Child::kill` sends SIGKILL.
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct Reply {
    status: u16,
    head: String,
    body: String,
}

impl Reply {
    fn json(&self) -> Value {
        assert!(self.head.contains("content-type: application/json"));
        serde_json::from_str(&self.body).unwrap()
    }

    fn expect(&self, status: u16, code: &str) -> Value {
        let body = self.json();
        assert_eq!(
            (self.status, &body["error"]["code"]),
            (status, &json!(code))
        );
        body
    }
}

/// Runs one MCP session and returns every line the server printed.
fn mcp(dir: &Path, messages: &[String]) -> Vec<Value> {
    let mut child = Command::new(BIN)
        .arg("mcp")
        .env("DATA_DIR", dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let input = messages.join("\n") + "\n";
    let writer = std::thread::spawn(move || stdin.write_all(input.as_bytes()).unwrap());
    let lines = BufReader::new(child.stdout.take().unwrap())
        .lines()
        .map(|l| serde_json::from_str(&l.unwrap()).unwrap())
        .collect();
    writer.join().unwrap();
    assert!(child.wait().unwrap().success());
    lines
}

fn rpc(id: u32, method: &str, params: Value) -> String {
    json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}).to_string()
}

fn call(id: u32, name: &str, arguments: Value) -> String {
    rpc(
        id,
        "tools/call",
        json!({"name": name, "arguments": arguments}),
    )
}

#[test]
fn http_contract() {
    let dir = TempDir::new();
    let server = Server::start(dir.path());
    assert_eq!(server.get("/healthz").json(), json!({"status": "ok"}));

    let created = server.request("POST", "/artifacts", &[], r#"{"title":"t","html":"<p>"}"#);
    assert_eq!(created.status, 201);
    assert!(created.head.contains("etag: \"v1\""));
    let id = created.json()["id"].as_str().unwrap().to_string();
    let path = format!("/artifacts/{id}");

    for tag in ["\"v1\"", "W/\"v1\"", "\"v9\", \"v1\"", "*"] {
        for p in [path.clone(), format!("{path}/versions/1")] {
            let reply = server.request("GET", &p, &[("If-None-Match", tag)], "");
            assert_eq!((reply.status, reply.body.as_str()), (304, ""), "{tag}");
            assert!(reply.head.contains("etag: \"v1\""));
        }
    }
    let reply = server.request("GET", &path, &[("If-None-Match", "\"v2\"")], "");
    assert_eq!(reply.status, 200);

    let put = |headers: &[(&str, &str)], body: &str| server.request("PUT", &path, headers, body);
    put(&[], r#"{"html":"x"}"#).expect(428, "precondition_required");
    put(&[], r#"{"html":""}"#).expect(400, "invalid_request");
    for tag in ["v1", "W/\"v1\"", "*", "\"v1\", \"v2\"", "\"v01\"", "\"v0\""] {
        put(&[("If-Match", tag)], r#"{"html":"x"}"#).expect(400, "invalid_request");
    }
    put(
        &[("If-Match", "\"v1\"")],
        r#"{"html":"x","expected_version":2}"#,
    )
    .expect(400, "invalid_request");
    let failed = put(&[("If-Match", "\"v7\"")], r#"{"html":"x"}"#);
    assert_eq!(
        failed.expect(412, "precondition_failed")["error"]["current_version"],
        1
    );
    let conflict = put(&[], r#"{"html":"x","expected_version":7}"#);
    assert_eq!(
        conflict.expect(409, "version_conflict")["error"]["current_version"],
        1
    );
    let ok = put(
        &[("If-Match", "\"v1\"")],
        r#"{"html":"x","expected_version":1}"#,
    );
    assert_eq!(ok.status, 200);
    assert!(ok.head.contains("etag: \"v2\""));

    let page = server.get(&format!("{path}/versions?limit=1")).json();
    let cursor = page["next_cursor"].as_str().unwrap();
    let rest = server
        .get(&format!("{path}/versions?limit=1&cursor={cursor}"))
        .json();
    assert_eq!(rest["versions"][0]["version"], 2);
    assert_eq!(rest["next_cursor"], Value::Null);
    for query in [
        "limit=0",
        "limit=101",
        "limit=x",
        "limit=",
        "cursor=",
        "cursor=zz",
    ] {
        server
            .get(&format!("{path}/versions?{query}"))
            .expect(400, "invalid_request");
    }

    for n in ["0", "-1", "x", "1.5"] {
        server
            .get(&format!("{path}/versions/{n}"))
            .expect(400, "invalid_request");
    }
    for p in [
        format!("{path}/versions/3"),
        format!("{path}/versions/99999999999999999999999"),
        format!("{path}/"),
        "/artifacts/unknown0".to_string(),
        "/artifacts".to_string(),
        "/nope".to_string(),
    ] {
        server.get(&p).expect(404, "not_found");
    }
    server
        .request("DELETE", &path, &[], "")
        .expect(404, "not_found");
    for body in ["", "{", "[]", r#"{"title":1,"html":"x"}"#] {
        server
            .request("POST", "/artifacts", &[], body)
            .expect(400, "invalid_request");
    }
    let huge = "a".repeat(3 * 1024 * 1024);
    server
        .request("POST", "/artifacts", &[], &huge)
        .expect(413, "too_large");
}

#[test]
fn mcp_protocol() {
    let dir = TempDir::new();
    let replies = mcp(
        dir.path(),
        &[
            rpc(1, "initialize", json!({"protocolVersion": "1999-01-01"})),
            json!({"jsonrpc": "2.0", "method": "notifications/initialized"}).to_string(),
            rpc(2, "tools/list", json!({})),
            call(3, "publish_artifact", json!({"title": " t ", "html": "x"})),
            call(4, "get_artifact", json!({"id": "unknown0"})),
            call(5, "nope", json!({})),
            rpc(6, "nope", json!({})),
            "not json".to_string(),
            call(7, "publish_artifact", json!({"title": "t"})),
        ],
    );
    assert_eq!(replies.len(), 8, "the notification gets no reply");
    assert_eq!(replies[0]["result"]["protocolVersion"], "2025-06-18");
    assert!(replies[0]["result"]["capabilities"]["tools"].is_object());
    let tools = replies[1]["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 4);
    assert!(tools.iter().all(|t| t["inputSchema"]["type"] == "object"));

    let published = &replies[2]["result"];
    assert_eq!(published["isError"], false);
    assert_eq!(published["structuredContent"]["title"], "t");
    let text = published["content"][0]["text"].as_str().unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(text).unwrap(),
        published["structuredContent"]
    );
    assert_eq!(replies[3]["result"]["isError"], true);
    assert_eq!(
        replies[3]["result"]["structuredContent"]["error"]["code"],
        "not_found"
    );
    assert_eq!(replies[4]["error"]["code"], -32602);
    assert_eq!(replies[5]["error"]["code"], -32601);
    assert_eq!(replies[6]["error"]["code"], -32700);
    assert_eq!(
        replies[7]["result"]["structuredContent"]["error"]["code"],
        "invalid_request"
    );
}

#[test]
fn writes_survive_sigkill_and_are_shared_between_adapters() {
    let dir = TempDir::new();
    let published = mcp(
        dir.path(),
        &[call(
            1,
            "publish_artifact",
            json!({"title": "t", "html": "one"}),
        )],
    );
    let id = published[0]["result"]["structuredContent"]["id"]
        .as_str()
        .unwrap()
        .to_string();
    let path = format!("/artifacts/{id}");

    let server = Server::start(dir.path());
    let updated = server.request("PUT", &path, &[], r#"{"html":"two","expected_version":1}"#);
    assert_eq!(updated.status, 200);
    drop(server); // SIGKILL

    let server = Server::start(dir.path());
    assert_eq!(server.get(&path).json(), updated.json());
    drop(server);

    let read = mcp(dir.path(), &[call(1, "get_artifact", json!({"id": id}))]);
    assert_eq!(read[0]["result"]["structuredContent"], updated.json());
}

#[test]
fn sigkill_during_writes_loses_nothing_acknowledged() {
    let dir = TempDir::new();
    let server = Server::start(dir.path());
    let body = json!({"title": "t", "html": "x".repeat(200_000)}).to_string();
    let created = server.request("POST", "/artifacts", &[], &body);
    let path = format!("/artifacts/{}", created.json()["id"].as_str().unwrap());
    let port = server.port;

    // Update in a loop on a second thread, then kill the server under it.
    let (sent, acknowledged) = std::sync::mpsc::channel();
    let writer_path = path.clone();
    let writer = std::thread::spawn(move || {
        for version in 1u64.. {
            let body =
                json!({"html": "y".repeat(200_000), "expected_version": version}).to_string();
            let Ok(mut stream) = TcpStream::connect(("127.0.0.1", port)) else {
                return;
            };
            let request = format!(
                "PUT {writer_path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\
                 Content-Length: {}\r\n\r\n{body}",
                body.len()
            );
            let mut reply = Vec::new();
            if stream.write_all(request.as_bytes()).is_err()
                || stream.read_to_end(&mut reply).is_err()
                || !reply.starts_with(b"HTTP/1.1 200")
            {
                return;
            }
            let _ = sent.send(version + 1);
        }
    });
    let mut last = 1;
    while last < 10 {
        last = acknowledged.recv_timeout(Duration::from_secs(30)).unwrap();
    }
    drop(server);
    writer.join().unwrap();
    last = acknowledged.try_iter().last().unwrap_or(last);

    let server = Server::start(dir.path());
    let latest = server.get(&path).json();
    let version = latest["version"].as_u64().unwrap();
    assert!(version >= last, "lost an acknowledged write");
    for v in 2..=version {
        let stored = server.get(&format!("{path}/versions/{v}")).json();
        assert_eq!(stored["html"].as_str().unwrap().len(), 200_000);
    }
}
