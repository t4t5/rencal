use super::*;

#[tokio::test]
async fn installs_view_scripts_and_styles() {
    let manifest = r#"id = "alice.board"
name = "Board"
description = "A board view"
min_rencal_version = "0.8.0"

[[contributes.views]]
id = "board"
name = "Board"
script = "dist/board.js"
css = "dist/board.css"
"#;
    let downloader = Arc::new(FixtureDownloader::new());
    downloader.set(
        "/repos/Alice/rencal-board/commits?per_page=1",
        200,
        format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#).into_bytes(),
    );
    downloader.set(
        &format!("/Alice/rencal-board/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        manifest.as_bytes().to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-board/{COMMIT_V1}/dist/board.js"),
        200,
        b"export default () => null".to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-board/{COMMIT_V1}/dist/board.css"),
        200,
        b".board {}".to_vec(),
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let inspection = manager.install("Alice/rencal-board").await.unwrap();

    assert_eq!(
        inspection.views,
        [PluginViewInspection {
            id: "board".into(),
            name: "Board".into(),
        }]
    );
    let package = temp.path().join("data/plugins/alice.board");
    assert_eq!(
        std::fs::read_to_string(package.join("dist/board.js")).unwrap(),
        "export default () => null"
    );
    assert_eq!(
        std::fs::read_to_string(package.join("dist/board.css")).unwrap(),
        ".board {}"
    );
    assert_eq!(
        manager.list().await.plugins[0].contributions,
        [ContributionKind::View]
    );
}

const BOARD_REPO: &str = "Alice/rencal-board";

const BOARD_MANIFEST: &str = r#"id = "alice.board"
name = "Board"
description = "A board view"
min_rencal_version = "0.8.0"

[[contributes.views]]
id = "board"
name = "Board"
script = "dist/board.js"
css = "dist/board.css"
"#;

/// Serve a release of the board plugin whose commit holds `files` and
/// whose assets are `(name, bytes)` pairs with their digests.
fn serve_board_release(
    downloader: &FixtureDownloader,
    commit: &str,
    tag: &str,
    manifest: &str,
    files: &[(&str, &[u8])],
    assets: &[(&str, &[u8])],
) {
    let release_assets: Vec<_> = assets
        .iter()
        .map(|(name, bytes)| {
            serde_json::json!({
                "name": name,
                "digest": format!("sha256:{}", sha256_hex(bytes)),
            })
        })
        .collect();
    let release =
        serde_json::to_vec(&serde_json::json!({ "tag_name": tag, "assets": release_assets }))
            .unwrap();
    downloader.set(
        &format!("/repos/{BOARD_REPO}/releases/latest"),
        200,
        release.clone(),
    );
    downloader.set(
        &format!("/repos/{BOARD_REPO}/releases/tags/{tag}"),
        200,
        release,
    );
    downloader.set(
        &format!("/repos/{BOARD_REPO}/commits?sha={tag}&per_page=1"),
        200,
        format!(r#"[{{"sha":"{commit}"}}]"#),
    );
    downloader.set(
        &format!("/{BOARD_REPO}/{commit}/rencal-plugin.toml"),
        200,
        manifest,
    );
    for (path, bytes) in files {
        downloader.set(&format!("/{BOARD_REPO}/{commit}/{path}"), 200, *bytes);
    }
    for (name, bytes) in assets {
        downloader.set(
            &format!("/{BOARD_REPO}/releases/download/{tag}/{name}"),
            200,
            *bytes,
        );
    }
}

fn board_package(temp: &tempfile::TempDir) -> PathBuf {
    temp.path().join("data/plugins/alice.board")
}

#[tokio::test]
async fn upgrades_a_tauri_install_of_a_dual_release_without_changing_versions() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    let react: &[(&str, &[u8])] = &[("board.js", b"react"), ("board.css", b"css")];
    serve_board_release(&downloader, COMMIT_V1, "v1", BOARD_MANIFEST, &[], react);
    manager.install(BOARD_REPO).await.unwrap();

    // Tauri kept the original TOML, but ignored the bundle and its digest.
    let dual = format!("{BOARD_MANIFEST}bundle = \"dist/board.nsh.js\"\n");
    let dir = board_package(&temp);
    std::fs::write(dir.join(MANIFEST_FILE), &dual).unwrap();
    let mut assets = react.to_vec();
    assets.push(("board.nsh.js", b"nsh"));
    serve_board_release(&downloader, COMMIT_V1, "v1", &dual, &[], &assets);
    serve_board_release(&downloader, COMMIT_V2, "v2", &dual, &[], &assets);
    let bundle = dir.join("dist/board.nsh.js");
    let url = format!("/{BOARD_REPO}/releases/download/v1/board.nsh.js");
    let commits = format!("/repos/{BOARD_REPO}/commits?sha=v1&per_page=1");
    downloader.set(&commits, 200, format!(r#"[{{"sha":"{COMMIT_V2}"}}]"#));
    let errors = manager.reconcile().await;
    assert!(errors[0].message.contains("locked commit"));
    assert_eq!(downloader.request_count(&url), 0);
    downloader.set(&commits, 200, format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#));

    downloader.set(&url, 200, "tampered");
    assert_eq!(manager.reconcile().await.len(), 1);
    assert!(!bundle.exists());
    assert_eq!(locked_plugins(&temp)[0].views.len(), 2);
    assert_eq!(std::fs::read(dir.join("dist/board.js")).unwrap(), b"react");

    downloader.set(&url, 200, "nsh");
    assert!(manager.reconcile().await.is_empty());
    let lock = &locked_plugins(&temp)[0];
    assert_eq!(lock.commit, COMMIT_V1);
    assert_eq!(lock.views.len(), 3);
    assert_eq!(lock.views[2].sha256, sha256_hex(b"nsh"));
    assert_eq!(std::fs::read(&bundle).unwrap(), b"nsh");
    assert!(manager.reconcile().await.is_empty());
    assert_eq!(downloader.request_count(&url), 2);

    manager.install(BOARD_REPO).await.unwrap();
    assert_eq!(locked_plugins(&temp)[0].commit, COMMIT_V2);
    assert_eq!(std::fs::read(&bundle).unwrap(), b"nsh");
}

#[tokio::test]
async fn installs_view_files_from_release_assets_and_restores_them() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_board_release(
        &downloader,
        COMMIT_V1,
        "v1.0.0",
        BOARD_MANIFEST,
        &[],
        &[("board.js", b"export default 1"), ("board.css", b".v1 {}")],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());

    let inspection = manager.install(BOARD_REPO).await.unwrap();

    assert_eq!(inspection.version, "v1.0.0");
    assert_eq!(
        std::fs::read_to_string(board_package(&temp).join("dist/board.js")).unwrap(),
        "export default 1"
    );
    assert_eq!(
        std::fs::read_to_string(board_package(&temp).join("dist/board.css")).unwrap(),
        ".v1 {}"
    );
    assert_eq!(
        locked_plugins(&temp)[0].views,
        [
            LockedViewAsset {
                file: "dist/board.js".into(),
                sha256: sha256_hex(b"export default 1"),
            },
            LockedViewAsset {
                file: "dist/board.css".into(),
                sha256: sha256_hex(b".v1 {}"),
            },
        ]
    );

    // A newer release must not leak into a restore of the locked one.
    serve_board_release(
        &downloader,
        COMMIT_V2,
        "v2.0.0",
        BOARD_MANIFEST,
        &[],
        &[("board.js", b"export default 2"), ("board.css", b".v2 {}")],
    );
    std::fs::remove_dir_all(board_package(&temp)).unwrap();
    assert!(manager.reconcile().await.is_empty());
    assert_eq!(
        std::fs::read_to_string(board_package(&temp).join("dist/board.js")).unwrap(),
        "export default 1"
    );

    std::fs::remove_dir_all(board_package(&temp)).unwrap();
    downloader.set(
        &format!("/{BOARD_REPO}/releases/download/v1.0.0/board.js"),
        200,
        b"replaced".to_vec(),
    );
    let errors = manager.reconcile().await;
    assert_eq!(errors.len(), 1);
    assert!(errors[0].message.contains("sha256 digest"), "{errors:?}");
    assert!(!board_package(&temp).exists());
}

#[tokio::test]
async fn view_files_without_a_release_asset_come_from_the_release_commit() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_board_release(
        &downloader,
        COMMIT_V1,
        "v1.0.0",
        BOARD_MANIFEST,
        &[("dist/board.css", b".committed {}")],
        &[("board.js", b"export default 1")],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    manager.install(BOARD_REPO).await.unwrap();

    assert_eq!(
        std::fs::read_to_string(board_package(&temp).join("dist/board.css")).unwrap(),
        ".committed {}"
    );
    let locks = locked_plugins(&temp);
    assert_eq!(locks[0].views.len(), 1);
    assert_eq!(locks[0].views[0].file, "dist/board.js");
}

#[tokio::test]
async fn view_asset_digest_mismatch_keeps_the_installed_view() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_board_release(
        &downloader,
        COMMIT_V1,
        "v1.0.0",
        BOARD_MANIFEST,
        &[],
        &[("board.js", b"export default 1"), ("board.css", b".v1 {}")],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install(BOARD_REPO).await.unwrap();

    serve_board_release(
        &downloader,
        COMMIT_V2,
        "v2.0.0",
        BOARD_MANIFEST,
        &[],
        &[("board.js", b"export default 2"), ("board.css", b".v2 {}")],
    );
    downloader.set(
        &format!("/{BOARD_REPO}/releases/download/v2.0.0/board.js"),
        200,
        b"tampered".to_vec(),
    );

    let error = manager.install(BOARD_REPO).await.unwrap_err();
    assert_eq!(error.kind, PluginInstallErrorKind::InvalidPackage);
    assert!(error.to_string().contains("sha256 digest"), "{error}");
    assert_eq!(
        std::fs::read_to_string(board_package(&temp).join("dist/board.js")).unwrap(),
        "export default 1"
    );
    assert_eq!(locked_plugins(&temp)[0].tag.as_deref(), Some("v1.0.0"));
}

#[tokio::test]
async fn rejects_view_assets_without_a_digest_or_with_ambiguous_names() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_board_release(&downloader, COMMIT_V1, "v1.0.0", BOARD_MANIFEST, &[], &[]);
    downloader.set(
        &format!("/repos/{BOARD_REPO}/releases/latest"),
        200,
        r#"{"tag_name":"v1.0.0","assets":[{"name":"board.js","digest":null}]}"#,
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());

    let error = manager.inspect(BOARD_REPO).await.unwrap_err();
    assert!(
        error.to_string().contains("has no sha256 digest"),
        "{error}"
    );

    let manifest = r#"id = "alice.board"
name = "Board"
description = "Two boards"
min_rencal_version = "0.8.0"

[[contributes.views]]
id = "week"
name = "Week"
script = "dist/week/index.js"

[[contributes.views]]
id = "month"
name = "Month"
script = "dist/month/index.js"
"#;
    serve_board_release(
        &downloader,
        COMMIT_V1,
        "v1.0.0",
        manifest,
        &[],
        &[("index.js", b"export default 1")],
    );

    let error = manager.inspect(BOARD_REPO).await.unwrap_err();
    assert!(error.to_string().contains("distinct names"), "{error}");
    assert!(manager.install(BOARD_REPO).await.is_err());
    assert!(!board_package(&temp).exists());
}

#[tokio::test]
async fn missing_view_files_point_to_release_assets() {
    let downloader = Arc::new(FixtureDownloader::new());
    downloader.set(
        &format!("/repos/{BOARD_REPO}/commits?per_page=1"),
        200,
        format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#).into_bytes(),
    );
    downloader.set(
        &format!("/{BOARD_REPO}/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        BOARD_MANIFEST,
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let error = manager.install(BOARD_REPO).await.unwrap_err();

    assert_eq!(error.kind, PluginInstallErrorKind::InvalidPackage);
    assert!(
        error
            .to_string()
            .contains(r#"publish a release with "board.js" attached"#),
        "{error}"
    );
}
