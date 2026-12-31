//! Installer tests use an in-memory downloader and temporary plugin directories.

mod catalog;
mod providers;
mod reconcile;
mod views;

use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Mutex as StdMutex;

use reqwest::{StatusCode, Url};
use tokio::sync::Notify;

use super::github::DownloadResponse;
use super::stage::sha256_hex;
use super::*;
use crate::plugins::{ContributionKind, FONT_FILE_LIMIT, load_plugins_file};

const COMMIT_V1: &str = "1111111111111111111111111111111111111111";
const COMMIT_V2: &str = "2222222222222222222222222222222222222222";
const TEST_TARGETS: &[&str] = &["x86_64-unknown-linux-musl", "x86_64-unknown-linux-gnu"];

const MANIFEST_V1: &str = r#"id = "alice.dusk"
name = "Dusk"
description = "A quiet theme"
min_rencal_version = "0.8.0"

[[contributes.themes]]
id = "dark"
name = "Dusk Dark"
css = "themes/dark.css"
appearance = "dark"
"#;

const MANIFEST_WITH_FONTS: &str = r#"id = "alice.dusk"
name = "Dusk"
description = "A quiet theme"
min_rencal_version = "0.8.0"

[[contributes.fonts]]
family = "Pixel"
file = "fonts/pixel.woff2"

[[contributes.fonts]]
family = "Pixel"
file = "fonts/pixel.woff2"
weight = 700

[[contributes.themes]]
id = "dark"
name = "Dusk Dark"
css = "themes/dark.css"
appearance = "dark"
"#;

struct FixtureDownloader {
    base: Url,
    responses: Arc<StdMutex<HashMap<String, (u16, Vec<u8>)>>>,
    requests: Arc<StdMutex<HashMap<String, usize>>>,
    pause: Arc<StdMutex<Option<DownloadPause>>>,
}

#[derive(Clone)]
struct DownloadPause {
    path: String,
    started: Arc<Notify>,
    resume: Arc<Notify>,
}

impl FixtureDownloader {
    fn new() -> Self {
        Self {
            base: Url::parse("https://fixture.invalid/").unwrap(),
            responses: Arc::new(StdMutex::new(HashMap::new())),
            requests: Arc::new(StdMutex::new(HashMap::new())),
            pause: Arc::new(StdMutex::new(None)),
        }
    }

    fn set(&self, path: &str, status: u16, body: impl Into<Vec<u8>>) {
        self.responses
            .lock()
            .unwrap()
            .insert(path.into(), (status, body.into()));
    }

    fn pause_on(&self, path: impl Into<String>) -> (Arc<Notify>, Arc<Notify>) {
        let pause = DownloadPause {
            path: path.into(),
            started: Arc::new(Notify::new()),
            resume: Arc::new(Notify::new()),
        };
        let handles = (pause.started.clone(), pause.resume.clone());
        *self.pause.lock().unwrap() = Some(pause);
        handles
    }

    fn request_count(&self, path: &str) -> usize {
        self.requests
            .lock()
            .unwrap()
            .get(path)
            .copied()
            .unwrap_or_default()
    }
}

impl Downloader for FixtureDownloader {
    fn get(
        &self,
        url: Url,
        limit: usize,
    ) -> Pin<Box<dyn Future<Output = Result<DownloadResponse, PluginInstallError>> + Send + '_>>
    {
        Box::pin(async move {
            let mut key = url.path().to_owned();
            if let Some(query) = url.query() {
                key.push('?');
                key.push_str(query);
            }
            *self
                .requests
                .lock()
                .unwrap()
                .entry(key.clone())
                .or_default() += 1;
            let (status, bytes) = self
                .responses
                .lock()
                .unwrap()
                .get(&key)
                .cloned()
                .unwrap_or((404, Vec::new()));
            if bytes.len() > limit {
                return Err(PluginInstallError::invalid_package(format!(
                    "download exceeds the {limit} byte limit"
                )));
            }
            let pause = self.pause.lock().unwrap().clone();
            if let Some(pause) = pause.filter(|pause| pause.path == key) {
                pause.started.notify_one();
                pause.resume.notified().await;
            }
            Ok(DownloadResponse {
                status: StatusCode::from_u16(status).unwrap(),
                rate_limited: status == 429,
                retry_after: None,
                bytes,
            })
        })
    }
}

fn manager(temp: &tempfile::TempDir, downloader: Arc<FixtureDownloader>) -> PluginManager {
    PluginManager::with_downloader(
        temp.path().join("config/plugins.toml"),
        temp.path().join("data/plugins.lock"),
        temp.path().join("data/plugins"),
        GithubUrls {
            api: downloader.base.clone(),
            raw: downloader.base.clone(),
            web: downloader.base.clone(),
        },
        TEST_TARGETS,
        downloader,
    )
}

fn locked_plugins(temp: &tempfile::TempDir) -> Vec<PluginLockEntry> {
    load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
        .unwrap()
        .plugins
}

fn serve_v1(downloader: &FixtureDownloader) {
    downloader.set(
        "/repos/Alice/rencal-dusk/releases/latest",
        200,
        br#"{"tag_name":"v1.0.0"}"#.to_vec(),
    );
    downloader.set(
        "/repos/Alice/rencal-dusk/commits?sha=v1.0.0&per_page=1",
        200,
        format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#).into_bytes(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        MANIFEST_V1.as_bytes().to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/themes/dark.css"),
        200,
        b"--background: #111;".to_vec(),
    );
}

fn serve_fonts(downloader: &FixtureDownloader, commit: &str, manifest: &str, font: &[u8]) {
    downloader.set(
        &format!("/Alice/rencal-dusk/{commit}/rencal-plugin.toml"),
        200,
        manifest.as_bytes().to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{commit}/themes/dark.css"),
        200,
        b"--font-body: Pixel;".to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{commit}/fonts/pixel.woff2"),
        200,
        font.to_vec(),
    );
}

fn write_local_checkout(path: &Path) {
    write_local_checkout_as(path, "alice.dusk");
}

fn write_local_checkout_as(path: &Path, id: &str) {
    std::fs::create_dir_all(path.join("themes")).unwrap();
    std::fs::write(
        path.join(MANIFEST_FILE),
        MANIFEST_V1.replacen("alice.dusk", id, 1),
    )
    .unwrap();
    std::fs::write(path.join("themes/dark.css"), "--background: local;").unwrap();
}

#[tokio::test]
async fn inspects_installs_and_uninstalls_a_release() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let inspection = manager.inspect("Alice/rencal-dusk").await.unwrap();
    assert_eq!(inspection.id, "alice.dusk");
    assert_eq!(inspection.themes[0].name, "Dusk Dark");
    assert!(inspection.compatible);

    manager.install("Alice/rencal-dusk").await.unwrap();
    assert_eq!(
        std::fs::read_to_string(temp.path().join("data/plugins/alice.dusk/themes/dark.css"))
            .unwrap(),
        "--background: #111;"
    );
    let declarations = load_plugins_file(&temp.path().join("config/plugins.toml")).unwrap();
    assert_eq!(declarations.plugins, ["Alice/rencal-dusk"]);
    let locks = load_plugin_lock_file(&temp.path().join("data/plugins.lock")).unwrap();
    assert_eq!(locks.plugins[0].commit, COMMIT_V1);

    manager.uninstall("alice.dusk").await.unwrap();
    assert!(!temp.path().join("data/plugins/alice.dusk").exists());
    assert!(
        load_plugins_file(&temp.path().join("config/plugins.toml"))
            .unwrap()
            .plugins
            .is_empty()
    );
}

#[tokio::test]
async fn inspects_and_installs_deduplicated_font_files() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    serve_fonts(&downloader, COMMIT_V1, MANIFEST_WITH_FONTS, b"wOF2font-v1");
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());

    let inspection = manager.inspect("Alice/rencal-dusk").await.unwrap();
    assert_eq!(inspection.fonts.len(), 2);
    assert_eq!(inspection.fonts[0].family, "Pixel");
    assert_eq!(inspection.fonts[0].weight, 400);
    assert_eq!(inspection.fonts[1].weight, 700);

    manager.install("Alice/rencal-dusk").await.unwrap();
    let font_path = temp
        .path()
        .join("data/plugins/alice.dusk/fonts/pixel.woff2");
    assert_eq!(std::fs::read(font_path).unwrap(), b"wOF2font-v1");
    let request_path = format!("/Alice/rencal-dusk/{COMMIT_V1}/fonts/pixel.woff2");
    assert_eq!(downloader.request_count(&request_path), 1);
}

#[tokio::test]
async fn invalid_font_downloads_do_not_replace_an_installed_package() {
    for (status, font) in [
        (404, Vec::new()),
        (200, vec![b'x'; FONT_FILE_LIMIT + 1]),
        (200, b"not-a-woff2".to_vec()),
    ] {
        let downloader = Arc::new(FixtureDownloader::new());
        serve_v1(&downloader);
        let temp = tempfile::tempdir().unwrap();
        let manager = manager(&temp, downloader.clone());
        manager.install("Alice/rencal-dusk").await.unwrap();

        let manifest_v2 = MANIFEST_WITH_FONTS.replace("1.0.0", "2.0.0");
        downloader.set(
            "/repos/Alice/rencal-dusk/releases/latest",
            200,
            br#"{"tag_name":"v2.0.0"}"#.to_vec(),
        );
        downloader.set(
            "/repos/Alice/rencal-dusk/commits?sha=v2.0.0&per_page=1",
            200,
            format!(r#"[{{"sha":"{COMMIT_V2}"}}]"#).into_bytes(),
        );
        serve_fonts(&downloader, COMMIT_V2, &manifest_v2, &font);
        downloader.set(
            &format!("/Alice/rencal-dusk/{COMMIT_V2}/fonts/pixel.woff2"),
            status,
            font,
        );

        assert!(manager.install("Alice/rencal-dusk").await.is_err());
        assert_eq!(
            std::fs::read_to_string(temp.path().join("data/plugins/alice.dusk/themes/dark.css"))
                .unwrap(),
            "--background: #111;"
        );
        assert_eq!(
            load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
                .unwrap()
                .plugins[0]
                .commit,
            COMMIT_V1
        );
    }
}

#[tokio::test]
async fn package_limit_counts_font_bytes() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let manifest = MANIFEST_WITH_FONTS
        .replace(
            "[[contributes.fonts]]\nfamily = \"Pixel\"\nfile = \"fonts/pixel.woff2\"\nweight = 700\n",
            "[[contributes.fonts]]\nfamily = \"Pixel\"\nfile = \"fonts/two.woff2\"\nweight = 700\n\n[[contributes.fonts]]\nfamily = \"Pixel\"\nfile = \"fonts/three.woff2\"\nweight = 900\n",
        );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        manifest,
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/themes/dark.css"),
        200,
        vec![b'c'; CSS_FILE_LIMIT],
    );
    for file in ["pixel.woff2", "two.woff2", "three.woff2"] {
        let mut bytes = vec![0; FONT_FILE_LIMIT];
        bytes[..4].copy_from_slice(b"wOF2");
        downloader.set(
            &format!("/Alice/rencal-dusk/{COMMIT_V1}/fonts/{file}"),
            200,
            bytes,
        );
    }
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let error = manager.install("Alice/rencal-dusk").await.unwrap_err();
    assert!(error.to_string().contains("package exceeds"));
    assert!(!temp.path().join("data/plugins/alice.dusk").exists());
}

#[tokio::test]
async fn updating_replaces_font_bytes() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    serve_fonts(&downloader, COMMIT_V1, MANIFEST_WITH_FONTS, b"wOF2font-v1");
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install("Alice/rencal-dusk").await.unwrap();

    downloader.set(
        "/repos/Alice/rencal-dusk/releases/latest",
        200,
        br#"{"tag_name":"v2.0.0"}"#.to_vec(),
    );
    downloader.set(
        "/repos/Alice/rencal-dusk/commits?sha=v2.0.0&per_page=1",
        200,
        format!(r#"[{{"sha":"{COMMIT_V2}"}}]"#).into_bytes(),
    );
    serve_fonts(
        &downloader,
        COMMIT_V2,
        &MANIFEST_WITH_FONTS.replace("1.0.0", "2.0.0"),
        b"wOF2font-v2",
    );

    manager.install("Alice/rencal-dusk").await.unwrap();
    assert_eq!(
        std::fs::read(
            temp.path()
                .join("data/plugins/alice.dusk/fonts/pixel.woff2")
        )
        .unwrap(),
        b"wOF2font-v2"
    );
}

#[tokio::test]
async fn installs_default_branch_head_without_a_release() {
    let downloader = Arc::new(FixtureDownloader::new());
    downloader.set(
        "/repos/Alice/rencal-dusk/commits?per_page=1",
        200,
        format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#).into_bytes(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        MANIFEST_V1.as_bytes().to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/themes/dark.css"),
        200,
        b"--background: #111;".to_vec(),
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let inspection = manager.install("Alice/rencal-dusk").await.unwrap();

    assert_eq!(inspection.version, &COMMIT_V1[..7]);
    let locks = load_plugin_lock_file(&temp.path().join("data/plugins.lock")).unwrap();
    assert_eq!(locks.plugins[0].commit, COMMIT_V1);
}

#[tokio::test]
async fn accepts_release_metadata_with_long_notes() {
    let downloader = Arc::new(FixtureDownloader::new());
    let release = format!(
        r#"{{"tag_name":"v1.0.0","body":"{}"}}"#,
        "x".repeat(125 * 1024)
    );
    downloader.set(
        "/repos/Alice/rencal-dusk/releases/latest",
        200,
        release.into_bytes(),
    );
    downloader.set(
        "/repos/Alice/rencal-dusk/commits?sha=v1.0.0&per_page=1",
        200,
        format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#).into_bytes(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        MANIFEST_V1.as_bytes().to_vec(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V1}/themes/dark.css"),
        200,
        b"--background: #111;".to_vec(),
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let inspection = manager.inspect("Alice/rencal-dusk").await.unwrap();

    assert_eq!(inspection.version, "v1.0.0");
}

#[tokio::test]
async fn failed_update_keeps_the_old_package_and_declaration() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install("Alice/rencal-dusk").await.unwrap();

    let manifest_v2 = MANIFEST_V1.replace("1.0.0", "2.0.0");
    downloader.set(
        "/repos/Alice/rencal-dusk/releases/latest",
        200,
        br#"{"tag_name":"v2.0.0"}"#.to_vec(),
    );
    downloader.set(
        "/repos/Alice/rencal-dusk/commits?sha=v2.0.0&per_page=1",
        200,
        format!(r#"[{{"sha":"{COMMIT_V2}"}}]"#).into_bytes(),
    );
    downloader.set(
        &format!("/Alice/rencal-dusk/{COMMIT_V2}/rencal-plugin.toml"),
        200,
        manifest_v2.into_bytes(),
    );
    let error = manager.install("Alice/rencal-dusk").await.unwrap_err();
    assert_eq!(error.kind, PluginInstallErrorKind::InvalidPackage);
    assert_eq!(
        std::fs::read_to_string(temp.path().join("data/plugins/alice.dusk/themes/dark.css"))
            .unwrap(),
        "--background: #111;"
    );
    let locks = load_plugin_lock_file(&temp.path().join("data/plugins.lock")).unwrap();
    assert_eq!(locks.plugins[0].commit, COMMIT_V1);
}

#[tokio::test]
async fn classifies_repository_release_and_rate_limit_failures() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());

    let invalid = manager.inspect("not-a-repository").await.unwrap_err();
    assert_eq!(invalid.kind, PluginInstallErrorKind::InvalidInput);

    let missing = manager.inspect("Alice/rencal-dusk").await.unwrap_err();
    assert_eq!(missing.kind, PluginInstallErrorKind::MissingRelease);

    downloader.set("/repos/Alice/rencal-dusk/releases/latest", 429, Vec::new());
    let limited = manager.inspect("Alice/rencal-dusk").await.unwrap_err();
    assert_eq!(limited.kind, PluginInstallErrorKind::RateLimited);
}

#[test]
fn accepts_repository_coordinates_and_github_urls() {
    for value in [
        "Alice/rencal-dusk",
        "https://github.com/Alice/rencal-dusk",
        "https://github.com/Alice/rencal-dusk/",
        "https://github.com/Alice/rencal-dusk.git",
    ] {
        let repository = Repository::parse(value).unwrap();
        assert_eq!(repository.owner, "Alice");
        assert_eq!(repository.name, "rencal-dusk");
        assert_eq!(repository.display, "Alice/rencal-dusk");
    }
}

#[test]
fn rejects_non_github_or_non_repository_urls() {
    for value in [
        "http://github.com/Alice/rencal-dusk",
        "https://example.com/Alice/rencal-dusk",
        "https://github.com/Alice/rencal-dusk/issues",
        "https://github.com/Alice/rencal-dusk?tab=readme",
    ] {
        let error = Repository::parse(value).unwrap_err();
        assert_eq!(error.kind, PluginInstallErrorKind::InvalidInput);
    }
}
