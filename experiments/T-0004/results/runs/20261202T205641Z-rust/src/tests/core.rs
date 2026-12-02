//! Capability core: validation, conflicts, pagination and durability.

mod common;

use std::sync::Arc;

use artifacts::capability::{Error, Html, Limit, Service, Title, Version};
use artifacts::storage::FsStorage;
use common::TempDir;

fn open(dir: &TempDir) -> Service {
    Service::new(Box::new(FsStorage::open(dir.path()).unwrap()))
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
fn validation_limits() {
    assert!(matches!(
        Title::new("  \t\n\u{3000}"),
        Err(Error::InvalidRequest(_))
    ));
    // Code points, not bytes or UTF-16 units, counted after trimming.
    assert!(Title::new(&format!("  {}  ", "😀".repeat(200))).is_ok());
    assert!(matches!(
        Title::new(&"é".repeat(201)),
        Err(Error::InvalidRequest(_))
    ));
    assert!(matches!(
        Html::new(String::new()),
        Err(Error::InvalidRequest(_))
    ));
    assert!(Html::new("a".repeat(1_048_576)).is_ok());
    assert!(matches!(
        Html::new("a".repeat(1_048_577)),
        Err(Error::TooLarge(_))
    ));
    // 524289 two-byte characters exceed the byte limit.
    assert!(matches!(
        Html::new("é".repeat(524_289)),
        Err(Error::TooLarge(_))
    ));
    assert!(Version::new(0).is_none());
    assert!(Limit::new(0).is_err());
    assert!(Limit::new(1).is_ok());
    assert!(Limit::new(100).is_ok());
    assert!(Limit::new(101).is_err());
}

#[test]
fn publish_update_get() {
    let dir = TempDir::new();
    let service = open(&dir);
    let body = "<p>\r\n\0 é 😀 </p>\n\n";
    let first = service
        .publish_artifact(title("  Hello  "), html(body))
        .unwrap();
    assert_eq!((first.version, first.title.as_str()), (1, "Hello"));
    assert_eq!(first.html, body);
    assert_eq!(first.created_at, first.updated_at);
    assert!(first.id.len() >= 8 && first.id.len() <= 64);

    let second = service
        .update_artifact(&first.id, v(1), html("two"), None)
        .unwrap();
    assert_eq!((second.version, second.title.as_str()), (2, "Hello"));
    assert_eq!(second.created_at, first.created_at);
    let third = service
        .update_artifact(&first.id, v(2), html("three"), Some(title("New")))
        .unwrap();

    assert_eq!(service.get_artifact(&first.id, None).unwrap(), third);
    assert_eq!(service.get_artifact(&first.id, Some(v(1))).unwrap(), first);
    assert_eq!(service.get_artifact(&first.id, Some(v(2))).unwrap(), second);
    assert!(matches!(
        service.get_artifact(&first.id, Some(v(4))),
        Err(Error::NotFound)
    ));
}

#[test]
fn conflicts_and_unknown_ids() {
    let dir = TempDir::new();
    let service = open(&dir);
    let a = service.publish_artifact(title("t"), html("x")).unwrap();
    for stale in [2, 99, u64::MAX] {
        assert!(matches!(
            service.update_artifact(&a.id, v(stale), html("y"), None),
            Err(Error::VersionConflict { current_version: 1 })
        ));
    }
    let upper = a.id.to_uppercase();
    for id in ["missing0", "../artifacts", "", "a/b", upper.as_str()] {
        assert!(
            matches!(service.get_artifact(id, None), Err(Error::NotFound)),
            "{id}"
        );
        assert!(matches!(
            service.update_artifact(id, v(1), html("y"), None),
            Err(Error::NotFound)
        ));
        assert!(matches!(
            service.list_versions(id, None, None),
            Err(Error::NotFound)
        ));
    }
}

#[test]
fn concurrent_updates_have_one_winner_per_version() {
    let dir = TempDir::new();
    let service = Arc::new(open(&dir));
    let id = service.publish_artifact(title("t"), html("x")).unwrap().id;
    for expected in 1..=20 {
        let threads: Vec<_> = (0..16)
            .map(|i| {
                let (service, id) = (service.clone(), id.clone());
                std::thread::spawn(move || {
                    let body = format!("writer {i}");
                    match service.update_artifact(&id, v(expected), html(&body), None) {
                        Ok(a) => Some((a.version, body)),
                        Err(Error::VersionConflict { current_version }) => {
                            assert_eq!(current_version, expected + 1);
                            None
                        }
                        Err(e) => panic!("{e:?}"),
                    }
                })
            })
            .collect();
        let winners: Vec<_> = threads
            .into_iter()
            .filter_map(|t| t.join().unwrap())
            .collect();
        assert_eq!(winners.len(), 1);
        let latest = service.get_artifact(&id, None).unwrap();
        assert_eq!((latest.version, latest.html), winners[0].clone());
    }
}

#[test]
fn pagination_and_cursors() {
    let dir = TempDir::new();
    let service = open(&dir);
    let id = service.publish_artifact(title("t1"), html("x")).unwrap().id;
    for n in 1..45 {
        service
            .update_artifact(&id, v(n), html("x"), Some(title(&format!("t{}", n + 1))))
            .unwrap();
    }
    let first = service.list_versions(&id, None, None).unwrap();
    assert_eq!(first.versions.len(), 20);
    let cursor = first.next_cursor.unwrap();

    // Cursors survive a restart.
    drop(service);
    let service = open(&dir);
    let mut seen: Vec<u64> = first.versions.iter().map(|s| s.version).collect();
    let mut next = Some(cursor.clone());
    while let Some(c) = next {
        let page = service
            .list_versions(&id, Some(Limit::new(5).unwrap()), Some(&c))
            .unwrap();
        for summary in &page.versions {
            assert_eq!(summary.title, format!("t{}", summary.version));
        }
        seen.extend(page.versions.iter().map(|s| s.version));
        next = page.next_cursor;
    }
    assert_eq!(seen, (1..=45).collect::<Vec<_>>());

    let exact = service
        .list_versions(&id, Some(Limit::new(45).unwrap()), None)
        .unwrap();
    assert_eq!(exact.next_cursor, None);

    let other = service.publish_artifact(title("o"), html("x")).unwrap().id;
    let tampered = cursor.replacen("20.", "21.", 1);
    let padded = format!("0{cursor}");
    for (target, bad) in [
        (&other, cursor.as_str()),
        (&id, ""),
        (&id, "20"),
        (&id, "nonsense"),
        (&id, tampered.as_str()),
        (&id, padded.as_str()),
    ] {
        assert!(
            matches!(
                service.list_versions(target, None, Some(bad)),
                Err(Error::InvalidRequest(_))
            ),
            "{bad}"
        );
    }
}

#[test]
fn data_survives_reopening_and_leftover_temp_files() {
    let dir = TempDir::new();
    let service = open(&dir);
    let a = service.publish_artifact(title("t"), html("one")).unwrap();
    let b = service
        .update_artifact(&a.id, v(1), html("two"), None)
        .unwrap();
    drop(service);
    // Simulate a write that was interrupted before its rename.
    std::fs::write(dir.path().join("tmp/123-0"), "{\"tit").unwrap();

    let service = open(&dir);
    assert_eq!(service.get_artifact(&a.id, None).unwrap(), b);
    assert_eq!(service.get_artifact(&a.id, Some(v(1))).unwrap(), a);
    assert_eq!(
        service
            .update_artifact(&a.id, v(2), html("three"), None)
            .unwrap()
            .version,
        3
    );
}
