mod common;

use std::sync::Barrier;

use artifacts::capability::*;
use common::{TempDir, service};

fn given(s: &str) -> Input<String> {
    Input::Given(s.to_string())
}

fn publish(s: &Service, title: &str, html: &str) -> Result<Artifact> {
    s.publish_artifact(Publish {
        title: given(title),
        html: given(html),
    })
}

fn update(s: &Service, id: &str, expected: u64, html: &str) -> Result<Artifact> {
    s.update_artifact(Update {
        id: given(id),
        expected_version: Input::Given(expected),
        html: given(html),
        ..Default::default()
    })
}

fn get(s: &Service, id: &str, version: Input<u64>) -> Result<Artifact> {
    s.get_artifact(Get {
        id: given(id),
        version,
    })
}

fn list(s: &Service, id: &str, limit: Input<u64>, cursor: Input<String>) -> Result<VersionPage> {
    s.list_versions(List {
        id: given(id),
        limit,
        cursor,
    })
}

fn code<T: std::fmt::Debug>(result: Result<T>) -> Code {
    result.unwrap_err().code
}

#[test]
fn publish_get_update_and_versions() {
    let dir = TempDir::new();
    let s = service(dir.path());
    let html = "<p>\r\n\0 héllo 🎉</p>\n\n";
    let first = publish(&s, "  Title \n", html).unwrap();
    assert_eq!((first.version, first.title.as_str()), (1, "Title"));
    assert_eq!(first.html, html);
    assert_eq!(first.created_at, first.updated_at);
    assert!(first.created_at.ends_with('Z'));
    assert!((8..=64).contains(&first.id.len()));

    let second = update(&s, &first.id, 1, "two").unwrap();
    assert_eq!((second.version, second.title.as_str()), (2, "Title"));
    assert_eq!(second.created_at, first.created_at);
    let third = s
        .update_artifact(Update {
            id: given(&first.id),
            expected_version: Input::Given(2),
            html: given("three"),
            title: given(" New "),
            require_precondition: false,
        })
        .unwrap();
    assert_eq!(third.title, "New");

    assert_eq!(get(&s, &first.id, Input::Absent).unwrap(), third);
    assert_eq!(get(&s, &first.id, Input::Given(1)).unwrap(), first);
    assert_eq!(get(&s, &first.id, Input::Given(2)).unwrap(), second);
    assert_eq!(code(get(&s, &first.id, Input::Given(4))), Code::NotFound);
    assert_eq!(
        code(get(&s, &first.id, Input::Given(0))),
        Code::InvalidRequest
    );
}

#[test]
fn title_and_html_validation() {
    let dir = TempDir::new();
    let s = service(dir.path());
    // The limit counts code points, not bytes or UTF-16 units.
    assert!(publish(&s, &"🎉".repeat(200), "x").is_ok());
    assert!(publish(&s, &format!("  {}  ", "a".repeat(200)), "x").is_ok());
    for title in [&"🎉".repeat(201), "", "  \t\u{3000} "] {
        assert_eq!(code(publish(&s, title, "x")), Code::InvalidRequest);
    }
    // The limit counts UTF-8 bytes.
    assert!(publish(&s, "t", &"a".repeat(MAX_HTML_BYTES)).is_ok());
    assert_eq!(
        code(publish(&s, "t", &"a".repeat(MAX_HTML_BYTES + 1))),
        Code::TooLarge
    );
    assert_eq!(
        code(publish(&s, "t", &"é".repeat(MAX_HTML_BYTES / 2 + 1))),
        Code::TooLarge
    );
    assert_eq!(code(publish(&s, "t", "")), Code::InvalidRequest);
    for (title, html) in [
        (Input::Absent, given("x")),
        (Input::Invalid, given("x")),
        (given("t"), Input::Absent),
        (given("t"), Input::Invalid),
    ] {
        let result = s.publish_artifact(Publish { title, html });
        assert_eq!(code(result), Code::InvalidRequest);
    }
}

#[test]
fn update_error_precedence() {
    let dir = TempDir::new();
    let s = service(dir.path());
    let a = publish(&s, "t", "x").unwrap();
    let missing = "0".repeat(32);
    let attempt = |id: &str, expected, html: &str, require_precondition| {
        s.update_artifact(Update {
            id: given(id),
            expected_version: expected,
            html: given(html),
            title: Input::Absent,
            require_precondition,
        })
    };

    // validation, then precondition_required, then not_found, then conflict
    assert_eq!(
        code(attempt(&missing, Input::Absent, "", true)),
        Code::InvalidRequest
    );
    assert_eq!(
        code(attempt(&missing, Input::Absent, "x", true)),
        Code::PreconditionRequired
    );
    assert_eq!(
        code(attempt(&missing, Input::Absent, "x", false)),
        Code::InvalidRequest
    );
    assert_eq!(
        code(attempt(&missing, Input::Given(0), "x", true)),
        Code::InvalidRequest
    );
    assert_eq!(code(update(&s, &missing, 9, "x")), Code::NotFound);
    for expected in [2, u64::MAX] {
        let error = update(&s, &a.id, expected, "x").unwrap_err();
        assert_eq!(error.code, Code::VersionConflict);
        assert_eq!(error.current_version, Some(1));
    }
}

#[test]
fn unknown_and_hostile_ids_are_not_found() {
    let dir = TempDir::new();
    let s = service(dir.path());
    let a = publish(&s, "t", "x").unwrap();
    let upper = a.id.to_uppercase();
    for id in ["nope", "../../etc/passwd", "", &"0".repeat(32), &upper] {
        if id == a.id {
            continue;
        }
        assert_eq!(code(get(&s, id, Input::Absent)), Code::NotFound, "{id}");
        assert_eq!(code(update(&s, id, 1, "x")), Code::NotFound, "{id}");
        let page = list(&s, id, Input::Absent, Input::Absent);
        assert_eq!(code(page), Code::NotFound, "{id}");
    }
}

#[test]
fn pagination_and_cursors() {
    let dir = TempDir::new();
    let s = service(dir.path());
    let a = publish(&s, "t", "x").unwrap();
    let other = publish(&s, "t", "x").unwrap();
    for v in 1..45 {
        update(&s, &a.id, v, "x").unwrap();
    }

    let mut seen = Vec::new();
    let mut cursor = Input::Absent;
    let mut sizes = Vec::new();
    loop {
        let page = list(&s, &a.id, Input::Absent, cursor).unwrap();
        sizes.push(page.versions.len());
        seen.extend(page.versions.iter().map(|v| v.version));
        match page.next_cursor {
            Some(c) => cursor = Input::Given(c),
            None => break,
        }
    }
    assert_eq!(sizes, [20, 20, 5]);
    assert_eq!(seen, (1..=45).collect::<Vec<_>>());

    // A page ending exactly on the last version has no cursor.
    let all = list(&s, &a.id, Input::Given(45), Input::Absent).unwrap();
    assert_eq!(all.next_cursor, None);

    let issued = list(&s, &a.id, Input::Given(1), Input::Absent)
        .unwrap()
        .next_cursor
        .unwrap();
    // Cursors survive a restart.
    let restarted = service(dir.path());
    let next = list(&restarted, &a.id, Input::Given(1), given(&issued)).unwrap();
    assert_eq!(next.versions[0].version, 2);

    let tampered = issued.replacen("1.", "2.", 1);
    for bad in ["", "1", "garbage", &tampered, &format!("0{issued}")] {
        let result = list(&s, &a.id, Input::Absent, given(bad));
        assert_eq!(code(result), Code::InvalidRequest, "{bad}");
    }
    let foreign = list(&s, &other.id, Input::Absent, given(&issued));
    assert_eq!(code(foreign), Code::InvalidRequest);
    for limit in [Input::Given(0), Input::Given(101), Input::Invalid] {
        let result = list(&s, &a.id, limit, Input::Absent);
        assert_eq!(code(result), Code::InvalidRequest);
    }
}

#[test]
fn concurrent_updates_have_exactly_one_winner() {
    let dir = TempDir::new();
    let s = service(dir.path());
    let a = publish(&s, "t", "x").unwrap();
    const THREADS: usize = 16;
    for expected in 1..=20 {
        let barrier = Barrier::new(THREADS);
        let results: Vec<_> = std::thread::scope(|scope| {
            let handles: Vec<_> = (0..THREADS)
                .map(|i| {
                    let (s, barrier, id) = (&s, &barrier, &a.id);
                    scope.spawn(move || {
                        barrier.wait();
                        update(s, id, expected, &format!("writer {i}"))
                    })
                })
                .collect();
            handles.into_iter().map(|h| h.join().unwrap()).collect()
        });
        let winners: Vec<_> = results.iter().filter_map(|r| r.as_ref().ok()).collect();
        assert_eq!(winners.len(), 1);
        assert!(
            results
                .iter()
                .filter_map(|r| r.as_ref().err())
                .all(|e| e.code == Code::VersionConflict
                    && e.current_version == Some(expected + 1))
        );
        let stored = get(&s, &a.id, Input::Given(expected + 1)).unwrap();
        assert_eq!(&stored, winners[0]);
    }
}

#[test]
fn data_survives_reopening_and_leftover_temporaries() {
    let dir = TempDir::new();
    let (first, second) = {
        let s = service(dir.path());
        let first = publish(&s, "t", "one").unwrap();
        let second = update(&s, &first.id, 1, "two").unwrap();
        (first, second)
    };
    // What a crash in the middle of a write would leave behind.
    std::fs::write(dir.path().join("tmp/partial"), "{\"tit").unwrap();
    std::fs::create_dir(dir.path().join("tmp/staging")).unwrap();

    let s = service(dir.path());
    assert_eq!(get(&s, &first.id, Input::Given(1)).unwrap(), first);
    assert_eq!(get(&s, &first.id, Input::Absent).unwrap(), second);
    assert_eq!(update(&s, &first.id, 2, "three").unwrap().version, 3);
    assert_eq!(
        std::fs::read_dir(dir.path().join("tmp")).unwrap().count(),
        0
    );
}

#[test]
fn missing_data_dir_is_created() {
    let dir = TempDir::new();
    let nested = dir.path().join("a/b/c");
    let s = service(&nested);
    assert!(publish(&s, "t", "x").is_ok());
}
