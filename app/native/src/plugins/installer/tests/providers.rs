use super::*;

const TUTA_REPO: &str = "Alice/caldir-provider-tuta";
const MUSL: &str = "x86_64-unknown-linux-musl";
const GNU: &str = "x86_64-unknown-linux-gnu";
const TUTA_ICON: &str = r##"<?xml version="1.0"?>
<!-- Tuta -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#850122" d="M0 0h24v24H0z"/></svg>
"##;

const PROVIDER_MANIFEST: &str = r#"id = "alice.tuta"
name = "Tuta"
description = "Sync Tuta calendars"
min_rencal_version = "0.8.0"

[[contributes.providers]]
slug = "tuta"
name = "Tuta"
icon = "icons/tuta.svg"
bin = "caldir-provider-tuta-{target}.tar.gz"
"#;

const MIXED_THEME: &str = r#"
[[contributes.themes]]
id = "dark"
name = "Tuta Dark"
css = "themes/dark.css"
appearance = "dark"
"#;

fn tuta_asset(target: &str) -> String {
    format!("caldir-provider-tuta-{target}.tar.gz")
}

/// Entry names are written into the header directly: `set_path` refuses
/// the unsafe paths these tests need.
fn archive(entries: &[(&str, tar::EntryType, &[u8])]) -> Vec<u8> {
    let encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
    let mut builder = tar::Builder::new(encoder);
    for (path, kind, data) in entries {
        let mut header = tar::Header::new_gnu();
        header.as_old_mut().name[..path.len()].copy_from_slice(path.as_bytes());
        header.set_entry_type(*kind);
        header.set_mode(0o755);
        header.set_size(data.len() as u64);
        if matches!(kind, tar::EntryType::Symlink | tar::EntryType::Link) {
            header.set_link_name("/usr/bin/true").unwrap();
        }
        header.set_cksum();
        builder.append(&header, *data).unwrap();
    }
    builder.into_inner().unwrap().finish().unwrap()
}

/// The layout of the caldir-provider-tuta release archives.
fn tuta_archive(target: &str, binary: &[u8]) -> Vec<u8> {
    let directory = format!("caldir-provider-tuta-{target}");
    archive(&[
        (&format!("{directory}/"), tar::EntryType::Directory, b""),
        (
            &format!("{directory}/README.md"),
            tar::EntryType::Regular,
            b"readme",
        ),
        (
            &format!("{directory}/caldir-provider-tuta"),
            tar::EntryType::Regular,
            binary,
        ),
        (
            &format!("{directory}/LICENSE"),
            tar::EntryType::Regular,
            b"license",
        ),
    ])
}

/// Serve a release of `repo` whose assets are `(target, archive)` pairs.
fn serve_provider(
    downloader: &FixtureDownloader,
    repo: &str,
    commit: &str,
    tag: &str,
    manifest: &str,
    assets: &[(&str, &[u8])],
) {
    let release_assets: Vec<_> = assets
        .iter()
        .map(|(target, bytes)| {
            serde_json::json!({
                "name": tuta_asset(target),
                "digest": format!("sha256:{}", sha256_hex(bytes)),
            })
        })
        .collect();
    downloader.set(
        &format!("/repos/{repo}/releases/latest"),
        200,
        serde_json::to_vec(&serde_json::json!({ "tag_name": tag, "assets": release_assets }))
            .unwrap(),
    );
    downloader.set(
        &format!("/repos/{repo}/commits?sha={tag}&per_page=1"),
        200,
        format!(r#"[{{"sha":"{commit}"}}]"#),
    );
    downloader.set(
        &format!("/{repo}/{commit}/rencal-plugin.toml"),
        200,
        manifest,
    );
    downloader.set(&format!("/{repo}/{commit}/icons/tuta.svg"), 200, TUTA_ICON);
    downloader.set(
        &format!("/{repo}/{commit}/themes/dark.css"),
        200,
        "--background: #850122;",
    );
    for (target, bytes) in assets {
        downloader.set(
            &format!("/{repo}/releases/download/{tag}/{}", tuta_asset(target)),
            200,
            *bytes,
        );
    }
}

fn tuta_package(temp: &tempfile::TempDir) -> PathBuf {
    temp.path().join("data/plugins/alice.tuta")
}

fn tuta_binary(temp: &tempfile::TempDir) -> PathBuf {
    tuta_package(temp).join("bin/caldir-provider-tuta")
}

#[tokio::test]
async fn installs_only_the_provider_binary_from_a_release_asset() {
    let downloader = Arc::new(FixtureDownloader::new());
    let archive = tuta_archive(GNU, b"tuta-gnu");
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &archive)],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let inspection = manager.inspect(TUTA_REPO).await.unwrap();
    assert!(inspection.themes.is_empty());
    assert_eq!(
        inspection.providers,
        [PluginProviderInspection {
            slug: "tuta".into(),
            name: "Tuta".into(),
            asset: Some(tuta_asset(GNU)),
        }]
    );

    manager.install(TUTA_REPO).await.unwrap();

    assert_eq!(std::fs::read(tuta_binary(&temp)).unwrap(), b"tuta-gnu");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(tuta_binary(&temp))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o755);
    }
    assert_eq!(
        std::fs::read_to_string(tuta_package(&temp).join("icons/tuta.svg")).unwrap(),
        TUTA_ICON
    );
    let mut files: Vec<_> = std::fs::read_dir(tuta_package(&temp).join("bin"))
        .unwrap()
        .chain(std::fs::read_dir(tuta_package(&temp)).unwrap())
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    files.sort();
    assert_eq!(
        files,
        ["bin", "caldir-provider-tuta", "icons", "rencal-plugin.toml"]
    );

    let locks = locked_plugins(&temp);
    assert_eq!(locks[0].tag.as_deref(), Some("v1.0.0"));
    assert_eq!(
        locks[0].providers,
        [LockedProviderAsset {
            slug: "tuta".into(),
            target: GNU.into(),
            asset: tuta_asset(GNU),
            sha256: sha256_hex(&archive),
        }]
    );
    let scan = scan_packages(&temp.path().join("data/plugins"), None);
    assert_eq!(
        scan.packages[0].providers[0].binary,
        Some(tuta_binary(&temp))
    );

    manager.uninstall("alice.tuta").await.unwrap();
    assert!(!tuta_package(&temp).exists());
}

#[tokio::test]
async fn prefers_musl_provider_assets() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[
            (GNU, &tuta_archive(GNU, b"tuta-gnu")),
            (MUSL, &tuta_archive(MUSL, b"tuta-musl")),
        ],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());

    manager.install(TUTA_REPO).await.unwrap();

    assert_eq!(std::fs::read(tuta_binary(&temp)).unwrap(), b"tuta-musl");
    assert_eq!(locked_plugins(&temp)[0].providers[0].target, MUSL);
    let gnu_download = format!("/{TUTA_REPO}/releases/download/v1.0.0/{}", tuta_asset(GNU));
    assert_eq!(downloader.request_count(&gnu_download), 0);
}

#[tokio::test]
async fn digest_mismatch_keeps_the_installed_provider() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &tuta_archive(GNU, b"tuta-v1"))],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install(TUTA_REPO).await.unwrap();

    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V2,
        "v2.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &tuta_archive(GNU, b"tuta-v2"))],
    );
    downloader.set(
        &format!("/{TUTA_REPO}/releases/download/v2.0.0/{}", tuta_asset(GNU)),
        200,
        tuta_archive(GNU, b"tampered"),
    );

    let error = manager.install(TUTA_REPO).await.unwrap_err();
    assert_eq!(error.kind, PluginInstallErrorKind::InvalidPackage);
    assert!(error.to_string().contains("sha256 digest"), "{error}");
    assert_eq!(std::fs::read(tuta_binary(&temp)).unwrap(), b"tuta-v1");
    assert_eq!(locked_plugins(&temp)[0].tag.as_deref(), Some("v1.0.0"));
}

#[tokio::test]
async fn rejects_release_assets_without_a_digest() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &tuta_archive(GNU, b"tuta"))],
    );
    downloader.set(
        &format!("/repos/{TUTA_REPO}/releases/latest"),
        200,
        format!(
            r#"{{"tag_name":"v1.0.0","assets":[{{"name":"{}","digest":null}}]}}"#,
            tuta_asset(GNU)
        ),
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    let error = manager.inspect(TUTA_REPO).await.unwrap_err();
    assert!(
        error.to_string().contains("has no sha256 digest"),
        "{error}"
    );
    assert!(manager.install(TUTA_REPO).await.is_err());
    assert!(!tuta_package(&temp).exists());
}

#[tokio::test]
async fn providers_without_an_asset_for_this_platform_are_skipped() {
    let darwin = "aarch64-apple-darwin";
    let archive = tuta_archive(darwin, b"tuta-darwin");
    let temp = tempfile::tempdir().unwrap();

    let downloader = Arc::new(FixtureDownloader::new());
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(darwin, &archive)],
    );
    let manager_without_asset = manager(&temp, downloader);
    let inspection = manager_without_asset.inspect(TUTA_REPO).await.unwrap();
    assert_eq!(inspection.providers[0].asset, None);
    let error = manager_without_asset.install(TUTA_REPO).await.unwrap_err();
    assert_eq!(error.kind, PluginInstallErrorKind::Incompatible);
    assert_eq!(
        error.to_string(),
        format!("Tuta has no release asset for this platform ({MUSL}, {GNU})")
    );
    assert!(!tuta_package(&temp).exists());

    // A mixed package still installs its themes.
    let downloader = Arc::new(FixtureDownloader::new());
    let mixed = format!("{PROVIDER_MANIFEST}{MIXED_THEME}");
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        &mixed,
        &[(darwin, &archive)],
    );
    manager(&temp, downloader).install(TUTA_REPO).await.unwrap();
    assert!(tuta_package(&temp).join("themes/dark.css").is_file());
    assert!(!tuta_package(&temp).join("bin").exists());
    assert!(locked_plugins(&temp)[0].providers.is_empty());
}

#[tokio::test]
async fn rejects_unsafe_or_incomplete_provider_archives() {
    let binary = "caldir-provider-tuta";
    let nested = format!("dir/{binary}");
    let too_deep = format!("a/b/{binary}");
    let parent = format!("../{binary}");
    let absolute = format!("/{binary}");
    let regular = tar::EntryType::Regular;
    let cases: Vec<(Vec<u8>, &str)> = vec![
        (
            archive(&[(binary, tar::EntryType::Symlink, b"")]),
            "not a regular file",
        ),
        (
            archive(&[(&nested, tar::EntryType::Link, b"")]),
            "not a regular file",
        ),
        (archive(&[(&parent, regular, b"x")]), "not a relative path"),
        (
            archive(&[(&absolute, regular, b"x")]),
            "not a relative path",
        ),
        (
            archive(&[(binary, regular, b"x"), ("../evil", regular, b"x")]),
            "not a relative path",
        ),
        (archive(&[(&too_deep, regular, b"x")]), "does not contain"),
        (archive(&[("README.md", regular, b"x")]), "does not contain"),
        (
            archive(&[(binary, regular, b"x"), (&nested, regular, b"x")]),
            "more than once",
        ),
        (
            b"not a gzip archive".to_vec(),
            "could not read provider archive",
        ),
    ];
    for (bytes, expected) in cases {
        let downloader = Arc::new(FixtureDownloader::new());
        serve_provider(
            &downloader,
            TUTA_REPO,
            COMMIT_V1,
            "v1.0.0",
            PROVIDER_MANIFEST,
            &[(GNU, &bytes)],
        );
        let temp = tempfile::tempdir().unwrap();

        let error = manager(&temp, downloader)
            .install(TUTA_REPO)
            .await
            .unwrap_err();

        assert_eq!(error.kind, PluginInstallErrorKind::InvalidPackage);
        assert!(error.to_string().contains(expected), "{expected}: {error}");
        assert!(!tuta_package(&temp).exists());
        assert!(!temp.path().join("data/caldir-provider-tuta").exists());
    }
}

#[tokio::test]
async fn installs_a_provider_binary_at_the_archive_root() {
    let downloader = Arc::new(FixtureDownloader::new());
    let bytes = archive(&[("./caldir-provider-tuta", tar::EntryType::Regular, b"root")]);
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &bytes)],
    );
    let temp = tempfile::tempdir().unwrap();

    manager(&temp, downloader).install(TUTA_REPO).await.unwrap();

    assert_eq!(std::fs::read(tuta_binary(&temp)).unwrap(), b"root");
}

#[tokio::test]
async fn rejects_provider_icons_that_are_not_svg() {
    for icon in ["<html><body>Tuta</body></html>", "Tuta", "<svg><g></svg>"] {
        let downloader = Arc::new(FixtureDownloader::new());
        serve_provider(
            &downloader,
            TUTA_REPO,
            COMMIT_V1,
            "v1.0.0",
            PROVIDER_MANIFEST,
            &[(GNU, &tuta_archive(GNU, b"tuta"))],
        );
        downloader.set(
            &format!("/{TUTA_REPO}/{COMMIT_V1}/icons/tuta.svg"),
            200,
            icon,
        );
        let temp = tempfile::tempdir().unwrap();

        let error = manager(&temp, downloader)
            .install(TUTA_REPO)
            .await
            .unwrap_err();

        assert!(
            error.to_string().contains("is not an SVG image"),
            "{icon}: {error}"
        );
    }
}

#[tokio::test]
async fn provider_plugins_require_a_release() {
    let downloader = Arc::new(FixtureDownloader::new());
    downloader.set(
        &format!("/repos/{TUTA_REPO}/commits?per_page=1"),
        200,
        format!(r#"[{{"sha":"{COMMIT_V1}"}}]"#),
    );
    downloader.set(
        &format!("/{TUTA_REPO}/{COMMIT_V1}/rencal-plugin.toml"),
        200,
        PROVIDER_MANIFEST,
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);

    for error in [
        manager.inspect(TUTA_REPO).await.unwrap_err(),
        manager.install(TUTA_REPO).await.unwrap_err(),
    ] {
        assert_eq!(error.kind, PluginInstallErrorKind::MissingRelease);
        assert_eq!(
            error.to_string(),
            "provider plugins must be installed from a release"
        );
    }
}

#[tokio::test]
async fn restores_provider_binaries_from_the_locked_asset_and_digest() {
    let downloader = Arc::new(FixtureDownloader::new());
    let archive_v1 = tuta_archive(GNU, b"tuta-v1");
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &archive_v1)],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install(TUTA_REPO).await.unwrap();
    let latest = format!("/repos/{TUTA_REPO}/releases/latest");
    assert_eq!(downloader.request_count(&latest), 1);

    // A newer release must not leak into a restore of the locked one.
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V2,
        "v2.0.0",
        PROVIDER_MANIFEST,
        &[(MUSL, &tuta_archive(MUSL, b"tuta-v2"))],
    );
    std::fs::remove_dir_all(tuta_package(&temp)).unwrap();
    assert!(manager.reconcile().await.is_empty());
    assert_eq!(std::fs::read(tuta_binary(&temp)).unwrap(), b"tuta-v1");
    assert_eq!(downloader.request_count(&latest), 1);
    assert_eq!(
        locked_plugins(&temp)[0].providers[0].sha256,
        sha256_hex(&archive_v1)
    );

    std::fs::remove_dir_all(tuta_package(&temp)).unwrap();
    downloader.set(
        &format!("/{TUTA_REPO}/releases/download/v1.0.0/{}", tuta_asset(GNU)),
        200,
        tuta_archive(GNU, b"replaced"),
    );
    let errors = manager.reconcile().await;
    assert_eq!(errors.len(), 1);
    assert!(errors[0].message.contains("sha256 digest"), "{errors:?}");
    assert!(!tuta_package(&temp).exists());
    assert_eq!(locked_plugins(&temp)[0].tag.as_deref(), Some("v1.0.0"));
}

#[tokio::test]
async fn refuses_a_provider_slug_installed_by_another_plugin() {
    let downloader = Arc::new(FixtureDownloader::new());
    let archive = tuta_archive(GNU, b"tuta");
    serve_provider(
        &downloader,
        TUTA_REPO,
        COMMIT_V1,
        "v1.0.0",
        PROVIDER_MANIFEST,
        &[(GNU, &archive)],
    );
    let mirror = "Bob/tuta-mirror";
    serve_provider(
        &downloader,
        mirror,
        COMMIT_V2,
        "v1.0.0",
        &PROVIDER_MANIFEST.replacen("alice.tuta", "bob.tuta-mirror", 1),
        &[(GNU, &archive)],
    );
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install(TUTA_REPO).await.unwrap();

    let error = manager.install(mirror).await.unwrap_err();

    assert_eq!(error.kind, PluginInstallErrorKind::InvalidInput);
    assert_eq!(
        error.to_string(),
        "the \"tuta\" provider is already installed by Tuta (alice.tuta); uninstall it first"
    );
    assert!(!temp.path().join("data/plugins/bob.tuta-mirror").exists());
    // Updating the plugin that owns the slug is not a conflict.
    manager.install(TUTA_REPO).await.unwrap();
}
