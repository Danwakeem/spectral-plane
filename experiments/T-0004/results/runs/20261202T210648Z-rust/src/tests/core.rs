mod common;

use std::path::Path;
use std::sync::Barrier;

use artifacts::core::{Error, Html, Limit, Service, Title, Version};
use artifacts::storage::FsStorage;
use common::TempDir;

fn open(dir: &Path) -> Service<FsStorage> {
    Service::new(FsStorage::open(dir).unwrap()).unwrap()
}

fn title(s: &str) -> Title {
    Title::new(s).unwrap()
}

fn html(s: &str) -> Html {
    Html::new(s.to_owned()).unwrap()
}

fn v(n: u64) -> Version {
    Version::new(n).unwrap()
}

#[test]
fn title_is_trimmed_and_counted_in_code_points() {
    let dir = TempDir::new();
    let s = open(dir.path());
    let a = s
        .publish_artifact(title(" \u{3000}Hi\n "), html("x"))
        .unwrap();
    assert_eq!(a.title, "Hi");
    assert!(Title::new(&"😀".repeat(200)).is_ok());
    assert!(Title::new(&format!("  {}  ", "é".repeat(200))).is_ok());
    for bad in ["", " \t\n", &"😀".repeat(201)] {
        assert!(matches!(Title::new(bad), Err(Error::InvalidRequest(_))));
    }
}

#[test]
fn html_limit_is_in_bytes_and_content_is_unchanged() {
    assert!(matches!(
        Html::new(String::new()),
        Err(Error::InvalidRequest(_))
    ));
    assert!(Html::new("a".repeat(1_048_576)).is_ok());
    assert!(matches!(
        Html::new("a".repeat(1_048_577)),
        Err(Error::TooLarge(_))
    ));
    // 524,289 two-byte characters are over the byte limit.
    assert!(matches!(
        Html::new("é".repeat(524_289)),
        Err(Error::TooLarge(_))
    ));

    let dir = TempDir::new();
    let s = open(dir.path());
    let raw = "\u{feff}  <p>\r\n\0 é 😀</p>\n\n";
    let a = s.publish_artifact(title("t"), html(raw)).unwrap();
    assert_eq!(s.get_artifact(&a.id, None).unwrap().html, raw);
}

#[test]
fn version_and_limit_ranges() {
    assert!(Version::new(0).is_err());
    assert!(Limit::new(0).is_err());
    assert!(Limit::new(1).is_ok());
    assert!(Limit::new(100).is_ok());
    assert!(Limit::new(101).is_err());
}

#[test]
fn publish_update_get_and_conflicts() {
    let dir = TempDir::new();
    let s = open(dir.path());
    let first = s.publish_artifact(title("one"), html("<1>")).unwrap();
    assert_eq!(first.version, 1);
    assert_eq!(first.created_at, first.updated_at);
    assert!((8..=64).contains(&first.id.len()));

    let second = s
        .update_artifact(&first.id, v(1), html("<2>"), None)
        .unwrap();
    assert_eq!((second.version, second.title.as_str()), (2, "one"));
    assert_eq!(second.created_at, first.created_at);
    let third = s
        .update_artifact(&first.id, v(2), html("<3>"), Some(title("three")))
        .unwrap();
    assert_eq!(third.title, "three");

    for stale in [1, 2, 4, u64::MAX] {
        assert!(matches!(
            s.update_artifact(&first.id, v(stale), html("no"), None),
            Err(Error::VersionConflict { current: 3 })
        ));
    }
    assert_eq!(s.get_artifact(&first.id, None).unwrap(), third);
    assert_eq!(s.get_artifact(&first.id, Some(v(1))).unwrap(), first);
    assert_eq!(s.get_artifact(&first.id, Some(v(2))).unwrap(), second);
    assert!(matches!(
        s.get_artifact(&first.id, Some(v(4))),
        Err(Error::NotFound)
    ));
}

#[test]
fn unknown_and_hostile_ids_are_not_found() {
    let dir = TempDir::new();
    let s = open(dir.path());
    let a = s.publish_artifact(title("t"), html("x")).unwrap();
    let upper = a.id.to_uppercase();
    let mut ids = vec![
        "",
        "0123456789abcdef",
        "../../etc/passwd",
        "..",
        "aaaaaaaa/1",
    ];
    if upper != a.id {
        ids.push(&upper);
    }
    for id in ids {
        assert!(matches!(s.get_artifact(id, None), Err(Error::NotFound)));
        assert!(matches!(
            s.update_artifact(id, v(1), html("x"), None),
            Err(Error::NotFound)
        ));
        assert!(matches!(
            s.list_versions(id, None, None),
            Err(Error::NotFound)
        ));
    }
}

#[test]
fn pagination_and_cursors() {
    let dir = TempDir::new();
    let s = open(dir.path());
    let a = s.publish_artifact(title("v1"), html("x")).unwrap();
    for n in 1..45 {
        s.update_artifact(&a.id, v(n), html("x"), Some(title(&format!("v{}", n + 1))))
            .unwrap();
    }

    let page = s.list_versions(&a.id, None, None).unwrap();
    assert_eq!(page.versions.len(), 20);
    let cursor = page.next_cursor.unwrap();

    let mut seen = Vec::new();
    let mut next = None;
    loop {
        let page = s
            .list_versions(&a.id, Some(Limit::new(9).unwrap()), next.as_deref())
            .unwrap();
        for item in page.versions {
            assert_eq!(item.title, format!("v{}", item.version));
            seen.push(item.version);
        }
        next = page.next_cursor;
        if next.is_none() {
            break;
        }
    }
    assert_eq!(seen, (1..=45).collect::<Vec<_>>());

    // Cursors survive a restart, but only work for their own artifact.
    let s = open(dir.path());
    let rest = s.list_versions(&a.id, None, Some(&cursor)).unwrap();
    assert_eq!(rest.versions[0].version, 21);
    let other = s.publish_artifact(title("o"), html("x")).unwrap();
    let forged = cursor.replacen("20.", "21.", 1);
    let padded = format!("0{cursor}");
    for (id, bad) in [
        (&other.id, cursor.as_str()),
        (&a.id, ""),
        (&a.id, "20"),
        (&a.id, "garbage"),
        (&a.id, &forged),
        (&a.id, &padded),
    ] {
        assert!(matches!(
            s.list_versions(id, None, Some(bad)),
            Err(Error::InvalidRequest(_))
        ));
    }
}

#[test]
fn exactly_one_concurrent_update_wins() {
    let dir = TempDir::new();
    let s = open(dir.path());
    let a = s.publish_artifact(title("t"), html("x")).unwrap();
    const THREADS: usize = 16;

    for round in 1..=20u64 {
        let barrier = Barrier::new(THREADS);
        let winners: Vec<String> = std::thread::scope(|scope| {
            let handles: Vec<_> = (0..THREADS)
                .map(|i| {
                    let (s, a, barrier) = (&s, &a, &barrier);
                    scope.spawn(move || {
                        let body = format!("round {round} writer {i}");
                        barrier.wait();
                        match s.update_artifact(&a.id, v(round), html(&body), None) {
                            Ok(done) => {
                                assert_eq!(done.version, round + 1);
                                Some(body)
                            }
                            Err(Error::VersionConflict { current }) => {
                                assert_eq!(current, round + 1);
                                None
                            }
                            Err(e) => panic!("unexpected: {e:?}"),
                        }
                    })
                })
                .collect();
            handles
                .into_iter()
                .filter_map(|h| h.join().unwrap())
                .collect()
        });
        assert_eq!(winners.len(), 1);
        assert_eq!(s.get_artifact(&a.id, None).unwrap().html, winners[0]);
    }
}

#[test]
fn data_survives_reopen_and_interrupted_writes() {
    let dir = TempDir::new();
    let data = dir.path().join("not/yet/there");
    let (first, second) = {
        let s = open(&data);
        let first = s.publish_artifact(title("t"), html("<1>")).unwrap();
        let second = s
            .update_artifact(&first.id, v(1), html("<2>"), None)
            .unwrap();
        (first, second)
    };
    // What a kill in the middle of a write leaves behind: partial staged files.
    std::fs::write(data.join("tmp/999-0"), "{\"title\":").unwrap();
    std::fs::create_dir(data.join("tmp/999-1")).unwrap();

    let s = open(&data);
    assert_eq!(s.get_artifact(&first.id, None).unwrap(), second);
    assert_eq!(s.get_artifact(&first.id, Some(v(1))).unwrap(), first);
    assert_eq!(std::fs::read_dir(data.join("tmp")).unwrap().count(), 0);
    let third = s
        .update_artifact(&first.id, v(2), html("<3>"), None)
        .unwrap();
    assert_eq!(third.version, 3);
}
