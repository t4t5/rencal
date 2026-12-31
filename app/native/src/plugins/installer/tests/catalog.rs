use super::*;

#[tokio::test]
async fn lists_installed_missing_and_broken_packages_offline() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install("Alice/rencal-dusk").await.unwrap();
    downloader.responses.lock().unwrap().clear();

    let snapshot = manager.list().await;
    assert!(snapshot.errors.is_empty());
    assert_eq!(snapshot.plugins[0].name, "Dusk");
    assert_eq!(
        snapshot.plugins[0].repo.as_deref(),
        Some("Alice/rencal-dusk")
    );
    assert!(snapshot.plugins[0].error.is_none());

    std::fs::remove_file(temp.path().join("data/plugins/alice.dusk/themes/dark.css")).unwrap();
    assert!(
        manager.list().await.plugins[0]
            .error
            .as_ref()
            .unwrap()
            .contains("dark.css")
    );
    std::fs::remove_dir_all(temp.path().join("data/plugins/alice.dusk")).unwrap();
    assert!(
        manager.list().await.plugins[0]
            .error
            .as_ref()
            .unwrap()
            .contains("missing")
    );
    manager.uninstall("alice.dusk").await.unwrap();
    assert!(manager.list().await.plugins.is_empty());
}

#[tokio::test]
async fn lists_and_removes_manual_packages_without_hiding_config_errors() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();
    let config = temp.path().join("config/plugins.toml");
    std::fs::write(&config, "invalid toml").unwrap();
    let snapshot = manager.list().await;
    assert_eq!(snapshot.plugins[0].name, "Dusk");
    assert!(snapshot.plugins[0].repo.is_none());
    assert_eq!(snapshot.errors.len(), 1);
    assert!(manager.uninstall("alice.dusk").await.is_err());
    assert_eq!(std::fs::read_to_string(&config).unwrap(), "invalid toml");

    // Simulate the user repairing the config; the normal writer deliberately
    // refuses to overwrite malformed TOML.
    std::fs::write(&config, "plugins = []\n").unwrap();
    manager.uninstall("alice.dusk").await.unwrap();
    assert!(manager.list().await.plugins.is_empty());
    assert!(manager.uninstall("../plugins").await.is_err());
}

#[tokio::test]
async fn catalog_offers_newer_tags_and_preserves_last_good_entries() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install("Alice/rencal-dusk").await.unwrap();

    for (tag, update) in [
        ("v1.0.0+build.2", None),
        ("v0.9.0", None),
        (COMMIT_V2, Some(&COMMIT_V2[..7])),
        ("v1.10.0", Some("v1.10.0")),
    ] {
        downloader.set(
            "/plugins.json",
            200,
            serde_json::to_vec(&serde_json::json!([{
                "id": "alice.dusk", "name": "Dusk", "repo": "Alice/rencal-dusk",
                "description": "A quiet theme", "tag": tag, "stars": 42
            }]))
            .unwrap(),
        );
        assert!(manager.catalog().await.error.is_none());
        let installed = manager.list().await;
        assert_eq!(installed.plugins[0].version.as_deref(), Some("v1.0.0"));
        assert_eq!(installed.plugins[0].update_version.as_deref(), update);
    }

    downloader.set("/plugins.json", 503, Vec::new());
    let catalog = manager.catalog().await;
    assert!(catalog.error.unwrap().contains("503"));
    assert_eq!(catalog.plugins[0].tag, "v1.10.0");
    downloader.set("/plugins.json", 200, b"not json".to_vec());
    let catalog = manager.catalog().await;
    assert!(catalog.error.is_some());
    assert_eq!(catalog.plugins[0].tag, "v1.10.0");

    manager.uninstall("alice.dusk").await.unwrap();
    assert!(manager.list().await.plugins.is_empty());
}

#[tokio::test]
async fn rejects_catalog_entries_with_mismatched_owners() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    downloader.set(
        "/plugins.json",
        200,
        br#"[{
        "id":"alice.dusk", "name":"Dusk", "repo":"bob/dusk",
        "description":"Theme", "tag":"v1.0.0"
    }]"#
        .to_vec(),
    );
    let catalog = manager.catalog().await;
    assert!(catalog.error.unwrap().contains("does not match"));
    assert!(catalog.plugins.is_empty());
}

#[tokio::test]
async fn catalog_ignores_unknown_contribution_kinds() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    downloader.set(
        "/plugins.json",
        200,
        br#"[
        {"id":"alice.dusk", "name":"Dusk", "repo":"alice/dusk", "description":"Theme",
         "tag":"v1.0.0", "contributions":["theme", "widget", 7, "provider"]},
        {"id":"alice.tuta", "name":"Tuta", "repo":"alice/tuta", "description":"Provider",
         "tag":"v1.0.0", "contributions":"provider"},
        {"id":"alice.old", "name":"Old", "repo":"alice/old", "description":"Theme",
         "tag":"v1.0.0"}
    ]"#
        .to_vec(),
    );
    let catalog = manager.catalog().await;
    assert!(catalog.error.is_none(), "{:?}", catalog.error);
    let kinds: Vec<_> = catalog
        .plugins
        .iter()
        .map(|plugin| plugin.contributions.as_slice())
        .collect();
    assert_eq!(
        kinds,
        [
            &[ContributionKind::Theme, ContributionKind::Provider][..],
            &[],
            &[],
        ]
    );
}
