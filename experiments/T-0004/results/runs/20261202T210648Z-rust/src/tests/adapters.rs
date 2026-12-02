//! End-to-end tests of the real binary over HTTP and MCP stdio.

mod common;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::process::{Child, Command, Stdio};

use common::TempDir;
use serde_json::{Value, json};

const BIN: &str = env!("CARGO_BIN_EXE_artifacts");

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(data: &Path) -> Server {
        // Port 0 lets the OS choose; the server logs the address it bound.
        let mut child = Command::new(BIN)
            .arg("http")
            .env("DATA_DIR", data)
            .env("PORT", "0")
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let mut line = String::new();
        BufReader::new(child.stderr.take().unwrap())
            .read_line(&mut line)
            .unwrap();
        let port = line.trim().rsplit(':').next().unwrap().parse().unwrap();
        Server { child, port }
    }

    fn send(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Reply {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        let mut head = format!(
            "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nContent-Length: {}\r\n",
            body.len()
        );
        for (name, value) in headers {
            head += &format!("{name}: {value}\r\n");
        }
        stream.write_all(format!("{head}\r\n").as_bytes()).unwrap();
        stream.write_all(body.as_bytes()).unwrap();
        let mut text = String::new();
        stream.read_to_string(&mut text).unwrap();
        let (head, body) = text.split_once("\r\n\r\n").unwrap();
        let mut lines = head.lines();
        let status = lines.next().unwrap().split(' ').nth(1).unwrap();
        Reply {
            status: status.parse().unwrap(),
            headers: lines
                .filter_map(|l| l.split_once(": "))
                .map(|(n, v)| (n.to_lowercase(), v.to_owned()))
                .collect(),
            body: body.to_owned(),
        }
    }
}

impl Drop for Server {
    /// `Child::kill` is SIGKILL on Unix.
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct Reply {
    status: u16,
    headers: Vec<(String, String)>,
    body: String,
}

impl Reply {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, v)| v.as_str())
    }

    fn json(&self) -> Value {
        assert_eq!(self.header("content-type"), Some("application/json"));
        serde_json::from_str(&self.body).unwrap()
    }

    fn assert_error(&self, status: u16, code: &str) {
        assert_eq!(self.status, status, "{}", self.body);
        assert_eq!(self.json()["error"]["code"], code);
        assert!(self.json()["error"]["message"].is_string());
    }
}

fn publish(server: &Server) -> String {
    let reply = server.send(
        "POST",
        "/artifacts",
        &[],
        r#"{"title":" T ","html":"<p>1</p>"}"#,
    );
    assert_eq!(reply.status, 201);
    assert_eq!(reply.header("etag"), Some("\"v1\""));
    assert_eq!(reply.json()["title"], "T");
    reply.json()["id"].as_str().unwrap().to_owned()
}

#[test]
fn http_routes_etags_and_errors() {
    let dir = TempDir::new();
    let s = Server::start(dir.path());
    assert_eq!(
        s.send("GET", "/healthz", &[], "").json(),
        json!({"status": "ok"})
    );
    let id = publish(&s);
    let url = format!("/artifacts/{id}");

    let got = s.send("GET", &url, &[], "");
    assert_eq!((got.status, got.header("etag")), (200, Some("\"v1\"")));
    for tags in ["\"v1\"", "*", "\"v9\", \"v1\"", "W/\"v1\""] {
        for path in [url.clone(), format!("{url}/versions/1")] {
            let r = s.send("GET", &path, &[("If-None-Match", tags)], "");
            assert_eq!((r.status, r.body.as_str()), (304, ""));
            assert_eq!(r.header("etag"), Some("\"v1\""));
        }
    }
    assert_eq!(
        s.send("GET", &url, &[("If-None-Match", "\"v2\"")], "")
            .status,
        200
    );

    for bad in ["0", "-1", "abc", "1.0"] {
        s.send("GET", &format!("{url}/versions/{bad}"), &[], "")
            .assert_error(400, "invalid_request");
    }
    for path in [
        "/",
        "/nope",
        "/artifacts/",
        "/artifacts/missing0",
        &format!("{url}/versions/2"),
    ] {
        s.send("GET", path, &[], "").assert_error(404, "not_found");
    }
    s.send(
        "GET",
        &format!("{url}/versions/99999999999999999999999"),
        &[],
        "",
    )
    .assert_error(404, "not_found");
    s.send("DELETE", &url, &[], "")
        .assert_error(404, "not_found");
    for query in [
        "limit=0",
        "limit=101",
        "limit=x",
        "limit=",
        "cursor=bad",
        "limit=1&limit=2",
    ] {
        s.send("GET", &format!("{url}/versions?{query}"), &[], "")
            .assert_error(400, "invalid_request");
    }
    for body in [
        "",
        "[]",
        "{",
        r#"{"html":"x"}"#,
        r#"{"title":1,"html":"x"}"#,
        r#"{"title":"t","html":""}"#,
    ] {
        s.send("POST", "/artifacts", &[], body)
            .assert_error(400, "invalid_request");
    }
    let long = json!({"title": "t", "html": "a".repeat(1_048_577)}).to_string();
    s.send("POST", "/artifacts", &[], &long)
        .assert_error(413, "too_large");
    let huge = "x".repeat(9 * 1024 * 1024);
    s.send("POST", "/artifacts", &[], &huge)
        .assert_error(413, "too_large");
    // Valid html whose escaped form exceeds 2 MiB is still accepted.
    let escaped = json!({"title": "t", "html": "\u{1}".repeat(1_048_576)}).to_string();
    assert_eq!(s.send("POST", "/artifacts", &[], &escaped).status, 201);
}

#[test]
fn http_update_preconditions() {
    let dir = TempDir::new();
    let s = Server::start(dir.path());
    let url = format!("/artifacts/{}", publish(&s));
    let plain = r#"{"html":"2"}"#;

    s.send("PUT", &url, &[], plain)
        .assert_error(428, "precondition_required");
    // Validation, then precondition_required, then not_found.
    s.send("PUT", "/artifacts/missing0", &[], r#"{"html":""}"#)
        .assert_error(400, "invalid_request");
    s.send("PUT", "/artifacts/missing0", &[], plain)
        .assert_error(428, "precondition_required");
    s.send(
        "PUT",
        "/artifacts/missing0",
        &[("If-Match", "\"v1\"")],
        plain,
    )
    .assert_error(404, "not_found");
    for tag in [
        "v1",
        "W/\"v1\"",
        "*",
        "\"v0\"",
        "\"v01\"",
        "\"v1\", \"v2\"",
        "\"1\"",
    ] {
        s.send("PUT", &url, &[("If-Match", tag)], plain)
            .assert_error(400, "invalid_request");
    }
    s.send(
        "PUT",
        &url,
        &[("If-Match", "\"v1\"")],
        r#"{"html":"2","expected_version":2}"#,
    )
    .assert_error(400, "invalid_request");

    let ok = s.send(
        "PUT",
        &url,
        &[("If-Match", "\"v1\"")],
        r#"{"html":"2","expected_version":1}"#,
    );
    assert_eq!((ok.status, ok.header("etag")), (200, Some("\"v2\"")));
    assert_eq!(ok.json()["title"], "T");

    let failed = s.send("PUT", &url, &[("If-Match", "\"v1\"")], plain);
    failed.assert_error(412, "precondition_failed");
    assert_eq!(failed.json()["error"]["current_version"], 2);
    let conflict = s.send("PUT", &url, &[], r#"{"html":"3","expected_version":1}"#);
    conflict.assert_error(409, "version_conflict");
    assert_eq!(conflict.json()["error"]["current_version"], 2);
}

#[test]
fn http_parallel_updates_and_sigkill_durability() {
    let dir = TempDir::new();
    let server = Server::start(dir.path());
    let url = format!("/artifacts/{}", publish(&server));
    let statuses: Vec<u16> = std::thread::scope(|scope| {
        let handles: Vec<_> = (0..24)
            .map(|_| {
                scope.spawn(|| {
                    server
                        .send("PUT", &url, &[], r#"{"html":"2","expected_version":1}"#)
                        .status
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });
    assert_eq!(statuses.iter().filter(|&&s| s == 200).count(), 1);
    assert_eq!(statuses.iter().filter(|&&s| s == 409).count(), 23);
    let before = server.send("GET", &url, &[], "").body;

    drop(server); // SIGKILL
    let server = Server::start(dir.path());
    assert_eq!(server.send("GET", &url, &[], "").body, before);
}

/// Runs one MCP session: writes the lines, closes stdin, returns the replies.
fn mcp(data: &Path, lines: &[String]) -> Vec<Value> {
    let mut child = Command::new(BIN)
        .arg("mcp")
        .env("DATA_DIR", data)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let input: String = lines.iter().map(|l| format!("{l}\n")).collect();
    let writer = std::thread::spawn(move || stdin.write_all(input.as_bytes()).unwrap());
    let output = child.wait_with_output().unwrap();
    writer.join().unwrap();
    assert!(output.status.success());
    String::from_utf8(output.stdout)
        .unwrap()
        .lines()
        .map(|l| serde_json::from_str(l).unwrap())
        .collect()
}

fn request(id: u32, method: &str, params: Value) -> String {
    json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}).to_string()
}

fn call(id: u32, name: &str, arguments: Value) -> String {
    request(
        id,
        "tools/call",
        json!({"name": name, "arguments": arguments}),
    )
}

#[test]
fn mcp_protocol_and_sharing_data_with_http() {
    let dir = TempDir::new();
    let replies = mcp(
        dir.path(),
        &[
            request(
                1,
                "initialize",
                json!({"protocolVersion": "1999-01-01", "capabilities": {}}),
            ),
            json!({"jsonrpc": "2.0", "method": "notifications/initialized"}).to_string(),
            json!({"jsonrpc": "2.0", "method": "unknown/notification"}).to_string(),
            request(2, "tools/list", json!({})),
            call(
                3,
                "publish_artifact",
                json!({"title": " M ", "html": "<m>"}),
            ),
            call(4, "nope", json!({})),
            request(5, "nope", json!({})),
            "not json".to_owned(),
            call(6, "get_artifact", json!({"id": "missing0"})),
            call(
                7,
                "publish_artifact",
                json!({"title": "t", "html": "a".repeat(1_048_577)}),
            ),
        ],
    );
    assert_eq!(replies.len(), 8, "notifications get no reply");
    assert_eq!(replies[0]["result"]["protocolVersion"], "2025-06-18");
    assert!(replies[0]["result"]["capabilities"]["tools"].is_object());
    assert_eq!(replies[0]["result"]["serverInfo"]["name"], "artifacts");
    let tools = replies[1]["result"]["tools"].as_array().unwrap();
    let names: Vec<_> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    assert_eq!(
        names,
        [
            "publish_artifact",
            "get_artifact",
            "update_artifact",
            "list_versions"
        ]
    );
    assert!(tools.iter().all(|t| t["inputSchema"]["type"] == "object"));
    let published = &replies[2]["result"];
    assert_eq!(published["isError"], false);
    let text: Value =
        serde_json::from_str(published["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(text, published["structuredContent"]);
    assert_eq!(text["title"], "M");
    assert_eq!(replies[3]["error"]["code"], -32602);
    assert_eq!(replies[4]["error"]["code"], -32601);
    assert_eq!(replies[5]["error"]["code"], -32700);
    assert_eq!(replies[6]["result"]["isError"], true);
    assert_eq!(
        replies[6]["result"]["structuredContent"]["error"]["code"],
        "not_found"
    );
    assert_eq!(
        replies[7]["result"]["structuredContent"]["error"]["code"],
        "too_large"
    );

    // Written over MCP, read and revised over HTTP, then read back over MCP.
    let id = text["id"].as_str().unwrap();
    let server = Server::start(dir.path());
    let url = format!("/artifacts/{id}");
    assert_eq!(server.send("GET", &url, &[], "").json(), text);
    let updated = server.send("PUT", &url, &[], r#"{"html":"<h>","expected_version":1}"#);
    assert_eq!(updated.status, 200);
    drop(server);

    let replies = mcp(
        dir.path(),
        &[
            call(1, "get_artifact", json!({"id": id})),
            call(
                2,
                "update_artifact",
                json!({"id": id, "expected_version": 1, "html": "x"}),
            ),
            call(3, "list_versions", json!({"id": id, "limit": 1})),
            call(4, "list_versions", json!({"id": id, "limit": "1"})),
        ],
    );
    assert_eq!(replies[0]["result"]["structuredContent"], updated.json());
    let conflict = &replies[1]["result"]["structuredContent"]["error"];
    assert_eq!(conflict["code"], "version_conflict");
    assert_eq!(conflict["current_version"], 2);
    let page = &replies[2]["result"]["structuredContent"];
    assert_eq!(page["versions"][0]["version"], 1);
    assert!(page["next_cursor"].is_string());
    assert_eq!(
        replies[3]["result"]["structuredContent"]["error"]["code"],
        "invalid_request"
    );
}
