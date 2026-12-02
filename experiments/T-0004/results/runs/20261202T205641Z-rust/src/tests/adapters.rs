//! End-to-end tests of both adapters against the real binary.

mod common;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};

use common::TempDir;
use serde_json::{Value, json};

const BIN: &str = env!("CARGO_BIN_EXE_artifacts");

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(dir: &TempDir) -> Self {
        let mut child = Command::new(BIN)
            .arg("http")
            .env("DATA_DIR", dir.path())
            .env("PORT", "0")
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let mut line = String::new();
        let mut stderr = BufReader::new(child.stderr.take().unwrap());
        stderr.read_line(&mut line).unwrap();
        let port = line.trim().rsplit(':').next().unwrap().parse().unwrap();
        // Keep draining so the server never blocks or breaks on stderr.
        std::thread::spawn(move || std::io::copy(&mut stderr, &mut std::io::sink()));
        Server { child, port }
    }

    fn request(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Reply {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        let mut head = format!(
            "{method} {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Length: {}\r\n",
            body.len()
        );
        for (name, value) in headers {
            head += &format!("{name}: {value}\r\n");
        }
        stream.write_all((head + "\r\n").as_bytes()).unwrap();
        stream.write_all(body.as_bytes()).unwrap();
        let mut raw = String::new();
        stream.read_to_string(&mut raw).unwrap();
        let (head, body) = raw.split_once("\r\n\r\n").unwrap();
        Reply {
            status: head.split(' ').nth(1).unwrap().parse().unwrap(),
            head: head.to_ascii_lowercase(),
            body: body.to_owned(),
        }
    }

    /// SIGKILL on Unix.
    fn kill(mut self) {
        self.child.kill().unwrap();
        self.child.wait().unwrap();
    }
}

impl Drop for Server {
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
        assert!(
            self.head.contains("content-type: application/json"),
            "{}",
            self.head
        );
        serde_json::from_str(&self.body).unwrap()
    }

    fn expect_error(&self, status: u16, code: &str) {
        assert_eq!(
            (self.status, &self.json()["error"]["code"]),
            (status, &json!(code)),
            "{}",
            self.body
        );
    }
}

/// Runs an MCP session over the given lines and returns every output message.
fn mcp(dir: &TempDir, lines: &[String]) -> Vec<Value> {
    let mut child = Command::new(BIN)
        .arg("mcp")
        .env("DATA_DIR", dir.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let input = lines.join("\n") + "\n";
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

fn rpc(id: u64, method: &str, params: Value) -> String {
    json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}).to_string()
}

fn call(id: u64, name: &str, arguments: Value) -> String {
    rpc(
        id,
        "tools/call",
        json!({"name": name, "arguments": arguments}),
    )
}

#[test]
fn http_contract() {
    let dir = TempDir::new();
    let s = Server::start(&dir);
    let health = s.request("GET", "/healthz", &[], "");
    assert_eq!(
        (health.status, health.json()),
        (200, json!({"status": "ok"}))
    );

    let created = s.request(
        "POST",
        "/artifacts",
        &[],
        r#"{"title":" T ","html":"<p>1</p>"}"#,
    );
    assert_eq!(created.status, 201);
    assert!(created.head.contains("etag: \"v1\""));
    assert_eq!(created.json()["title"], "T");
    let path = format!("/artifacts/{}", created.json()["id"].as_str().unwrap());

    for tags in ["\"v1\"", "\"v9\", W/\"v1\"", "*"] {
        for target in [path.clone(), format!("{path}/versions/1")] {
            let r = s.request("GET", &target, &[("If-None-Match", tags)], "");
            assert_eq!((r.status, r.body.as_str()), (304, ""), "{tags}");
            assert!(r.head.contains("etag: \"v1\""));
        }
    }
    assert_eq!(
        s.request("GET", &path, &[("If-None-Match", "\"v2\"")], "")
            .status,
        200
    );

    let put = |headers: &[(&str, &str)], body: &str| s.request("PUT", &path, headers, body);
    put(&[], r#"{"html":"x"}"#).expect_error(428, "precondition_required");
    put(&[], r#"{"html":""}"#).expect_error(400, "invalid_request");
    put(&[], r#"{"html":"x","expected_version":0}"#).expect_error(400, "invalid_request");
    put(&[], r#"{"html":"x","expected_version":"1"}"#).expect_error(400, "invalid_request");
    put(
        &[("If-Match", "\"v1\"")],
        r#"{"html":"x","expected_version":2}"#,
    )
    .expect_error(400, "invalid_request");
    for bad in ["v1", "W/\"v1\"", "*", "\"v1\", \"v2\"", "\"v0\"", "\"v01\""] {
        put(&[("If-Match", bad)], r#"{"html":"x"}"#).expect_error(400, "invalid_request");
    }
    let failed = put(&[("If-Match", "\"v5\"")], r#"{"html":"x"}"#);
    failed.expect_error(412, "precondition_failed");
    assert_eq!(failed.json()["error"]["current_version"], 1);
    let conflict = put(&[], r#"{"html":"x","expected_version":5}"#);
    conflict.expect_error(409, "version_conflict");
    assert_eq!(conflict.json()["error"]["current_version"], 1);
    let updated = put(
        &[("If-Match", "\"v1\"")],
        r#"{"html":"2","expected_version":1}"#,
    );
    assert_eq!(updated.status, 200);
    assert!(updated.head.contains("etag: \"v2\""));
    assert_eq!(put(&[], r#"{"html":"3","expected_version":2}"#).status, 200);

    s.request("PUT", "/artifacts/missing0", &[], r#"{"html":"x"}"#)
        .expect_error(428, "precondition_required");
    s.request(
        "PUT",
        "/artifacts/missing0",
        &[("If-Match", "\"v1\"")],
        r#"{"html":"x"}"#,
    )
    .expect_error(404, "not_found");

    let page = s
        .request("GET", &format!("{path}/versions?limit=2"), &[], "")
        .json();
    assert_eq!(page["versions"].as_array().unwrap().len(), 2);
    let cursor = page["next_cursor"].as_str().unwrap();
    let rest = s
        .request("GET", &format!("{path}/versions?cursor={cursor}"), &[], "")
        .json();
    assert_eq!(rest["versions"][0]["version"], 3);
    assert_eq!(rest["next_cursor"], Value::Null);

    for query in [
        "limit=0",
        "limit=101",
        "limit=x",
        "limit=",
        "cursor=",
        "cursor=zz",
        "limit=1&limit=2",
    ] {
        s.request("GET", &format!("{path}/versions?{query}"), &[], "")
            .expect_error(400, "invalid_request");
    }
    for n in ["0", "-1", "abc", "1.5"] {
        s.request("GET", &format!("{path}/versions/{n}"), &[], "")
            .expect_error(400, "invalid_request");
    }
    for target in [
        "/",
        "/nope",
        "/artifacts",
        "/artifacts/",
        "/artifacts/missing0",
        "/artifacts/missing0/versions",
        &format!("{path}/versions/99999999999999999999999"),
    ] {
        s.request("GET", target, &[], "")
            .expect_error(404, "not_found");
    }
    s.request("DELETE", &path, &[], "")
        .expect_error(404, "not_found");

    for body in [
        "",
        "nope",
        "[]",
        r#"{"html":"x"}"#,
        r#"{"title":1,"html":"x"}"#,
        r#"{"title":"t","html":"\ud800"}"#,
    ] {
        s.request("POST", "/artifacts", &[], body)
            .expect_error(400, "invalid_request");
    }
    let big = json!({"title": "t", "html": "a".repeat(1_048_577)}).to_string();
    s.request("POST", "/artifacts", &[], &big)
        .expect_error(413, "too_large");
    s.request("POST", "/artifacts", &[], &"a".repeat(9 * 1024 * 1024))
        .expect_error(413, "too_large");
    let max = json!({"title": "t", "html": "a".repeat(1_048_576)}).to_string();
    assert_eq!(s.request("POST", "/artifacts", &[], &max).status, 201);
    // The worst case of JSON escaping for a document of the maximum size.
    let escaped = json!({"title": "t", "html": "\u{1}".repeat(1_048_576)}).to_string();
    assert_eq!(s.request("POST", "/artifacts", &[], &escaped).status, 201);
}

#[test]
fn writes_survive_sigkill_and_are_shared_between_adapters() {
    let dir = TempDir::new();
    let s = Server::start(&dir);
    let a = s
        .request("POST", "/artifacts", &[], r#"{"title":"t","html":"one"}"#)
        .json();
    let path = format!("/artifacts/{}", a["id"].as_str().unwrap());
    let b = s
        .request("PUT", &path, &[], r#"{"html":"two","expected_version":1}"#)
        .json();
    s.kill();

    let out = mcp(
        &dir,
        &[
            call(1, "get_artifact", json!({"id": a["id"]})),
            call(
                2,
                "update_artifact",
                json!({"id": a["id"], "expected_version": 2, "html": "three"}),
            ),
        ],
    );
    assert_eq!(out[0]["result"]["structuredContent"], b);
    let c = out[1]["result"]["structuredContent"].clone();
    assert_eq!(c["version"], 3);

    let s = Server::start(&dir);
    assert_eq!(s.request("GET", &path, &[], "").json(), c);
    assert_eq!(
        s.request("GET", &format!("{path}/versions/1"), &[], "")
            .json(),
        a
    );
}

#[test]
fn parallel_http_updates() {
    let dir = TempDir::new();
    let s = Server::start(&dir);
    let a = s
        .request("POST", "/artifacts", &[], r#"{"title":"t","html":"x"}"#)
        .json();
    let path = format!("/artifacts/{}", a["id"].as_str().unwrap());
    let mut statuses: Vec<u16> = std::thread::scope(|scope| {
        let threads: Vec<_> = (0..32)
            .map(|_| {
                scope.spawn(|| {
                    s.request("PUT", &path, &[], r#"{"html":"y","expected_version":1}"#)
                        .status
                })
            })
            .collect();
        threads.into_iter().map(|t| t.join().unwrap()).collect()
    });
    statuses.sort();
    assert_eq!(statuses[0], 200);
    assert!(statuses[1..].iter().all(|&s| s == 409), "{statuses:?}");
}

#[test]
fn mcp_protocol() {
    let dir = TempDir::new();
    let out = mcp(
        &dir,
        &[
            rpc(
                1,
                "initialize",
                json!({"protocolVersion": "1999-01-01", "capabilities": {}}),
            ),
            json!({"jsonrpc": "2.0", "method": "notifications/initialized"}).to_string(),
            json!({"jsonrpc": "2.0", "method": "unknown/notification"}).to_string(),
            rpc(2, "tools/list", json!({})),
            call(3, "publish_artifact", json!({"title": "t", "html": "<p/>"})),
            call(4, "get_artifact", json!({"id": "missing0"})),
            call(5, "publish_artifact", json!({"title": " ", "html": "x"})),
            call(
                6,
                "publish_artifact",
                json!({"title": "t", "html": "a".repeat(1_048_577)}),
            ),
            call(7, "update_artifact", json!({"id": "missing0", "html": "x"})),
            call(8, "nope", json!({})),
            rpc(9, "nope", json!({})),
            "not json".to_owned(),
            rpc(10, "ping", json!({})),
        ],
    );
    // Two notifications produce nothing.
    assert_eq!(out.len(), 11);
    assert_eq!(out[0]["result"]["protocolVersion"], "2025-06-18");
    assert!(out[0]["result"]["capabilities"]["tools"].is_object());
    assert_eq!(out[0]["result"]["serverInfo"]["name"], "artifacts");

    let tools = out[1]["result"]["tools"].as_array().unwrap();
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

    let ok = &out[2]["result"];
    assert_eq!(ok["isError"], false);
    let text: Value = serde_json::from_str(ok["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(text, ok["structuredContent"]);

    for (index, code) in [
        (3, "not_found"),
        (4, "invalid_request"),
        (5, "too_large"),
        (6, "invalid_request"),
    ] {
        assert_eq!(out[index]["result"]["isError"], true);
        assert_eq!(
            out[index]["result"]["structuredContent"]["error"]["code"],
            code
        );
    }
    assert_eq!(out[7]["error"]["code"], -32602);
    assert_eq!(out[8]["error"]["code"], -32601);
    assert_eq!(out[9]["error"]["code"], -32700);
    assert_eq!(out[10]["result"], json!({}));
}
