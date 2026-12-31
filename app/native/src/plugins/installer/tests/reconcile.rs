use super::*;
#[cfg(unix)]
use crate::plugins::LocalLockEntry;

#[tokio::test]
async fn restores_the_exact_declared_commit() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_fonts(&downloader, COMMIT_V1, MANIFEST_WITH_FONTS, b"wOF2restored");
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    save_plugins_file(
        &temp.path().join("config/plugins.toml"),
        &PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into()],
        },
    )
    .unwrap();
    save_plugin_lock_file(
        &temp.path().join("data/plugins.lock"),
        &PluginLockFile {
            plugins: vec![PluginLockEntry {
                id: "alice.dusk".into(),
                repo: "Alice/rencal-dusk".into(),
                commit: COMMIT_V1.into(),
                tag: None,
                providers: Vec::new(),
                views: Vec::new(),
            }],
            local: Vec::new(),
        },
    )
    .unwrap();

    assert!(manager.reconcile().await.is_empty());
    assert!(temp.path().join("data/plugins/alice.dusk").is_dir());
    assert_eq!(
        std::fs::read(
            temp.path()
                .join("data/plugins/alice.dusk/fonts/pixel.woff2")
        )
        .unwrap(),
        b"wOF2restored"
    );
}

#[tokio::test]
async fn resolves_a_repository_only_declaration_and_writes_the_lockfile() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    save_plugins_file(
        &temp.path().join("config/plugins.toml"),
        &PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into()],
        },
    )
    .unwrap();

    assert!(manager.reconcile().await.is_empty());
    assert!(temp.path().join("data/plugins/alice.dusk").is_dir());
    let locks = load_plugin_lock_file(&temp.path().join("data/plugins.lock")).unwrap();
    assert_eq!(locks.plugins[0].id, "alice.dusk");
    assert_eq!(locks.plugins[0].commit, COMMIT_V1);
}

#[tokio::test]
async fn restore_does_not_readd_a_declaration_removed_during_download() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let (started, resume) =
        downloader.pause_on(format!("/Alice/rencal-dusk/{COMMIT_V1}/themes/dark.css"));
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let declarations_path = temp.path().join("config/plugins.toml");
    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into()],
        },
    )
    .unwrap();

    let task = tokio::spawn({
        let manager = manager.clone();
        async move { manager.reconcile().await }
    });
    started.notified().await;
    save_plugins_file(&declarations_path, &PluginsFile::default()).unwrap();
    resume.notify_one();

    assert!(task.await.unwrap().is_empty());
    assert!(
        load_plugins_file(&declarations_path)
            .unwrap()
            .plugins
            .is_empty()
    );
    assert!(!temp.path().join("data/plugins/alice.dusk").exists());
    assert!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .plugins
            .is_empty()
    );
}

#[tokio::test]
async fn reconcile_prunes_undeclared_managed_packages_only() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();
    let manual = temp.path().join("data/plugins/local.manual");
    std::fs::create_dir_all(&manual).unwrap();
    std::fs::write(manual.join("notes.txt"), "unmanaged").unwrap();
    save_plugins_file(
        &temp.path().join("config/plugins.toml"),
        &PluginsFile::default(),
    )
    .unwrap();

    assert!(manager.reconcile().await.is_empty());

    assert!(!temp.path().join("data/plugins/alice.dusk").exists());
    assert!(manual.is_dir());
    assert!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .plugins
            .is_empty()
    );
}

#[cfg(unix)]
#[tokio::test]
async fn reconcile_leaves_an_unlocked_symlinked_checkout_alone() {
    use std::os::unix::fs::symlink;

    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let packages = temp.path().join("data/plugins");
    let checkout = temp.path().join("checkout");
    std::fs::create_dir_all(&packages).unwrap();
    std::fs::create_dir_all(&checkout).unwrap();
    symlink(&checkout, packages.join("local.checkout")).unwrap();

    assert!(manager.reconcile().await.is_empty());

    assert!(
        std::fs::symlink_metadata(packages.join("local.checkout"))
            .unwrap()
            .file_type()
            .is_symlink()
    );
    assert!(checkout.is_dir());
}

#[cfg(unix)]
#[tokio::test]
async fn reconcile_links_a_local_checkout_and_lists_it() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let checkout = temp.path().join("checkout");
    write_local_checkout(&checkout);
    save_plugins_file(
        &temp.path().join("config/plugins.toml"),
        &PluginsFile {
            plugins: vec![checkout.display().to_string()],
        },
    )
    .unwrap();

    assert!(manager.reconcile().await.is_empty());
    let link = temp.path().join("data/plugins/alice.dusk");
    assert!(
        std::fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink()
    );
    assert_eq!(
        std::fs::canonicalize(link).unwrap(),
        checkout.canonicalize().unwrap()
    );
    let snapshot = manager.list().await;
    assert!(snapshot.errors.is_empty(), "{:?}", snapshot.errors);
    assert_eq!(snapshot.plugins[0].name, "Dusk");
    assert_eq!(snapshot.plugins[0].local_dir.as_deref(), checkout.to_str());
    assert_eq!(snapshot.plugins[0].repo, None);
    assert!(snapshot.plugins[0].description.is_some());
    assert_eq!(
        snapshot.plugins[0].contributions,
        vec![ContributionKind::Theme]
    );
    assert_eq!(snapshot.plugins[0].preview_url, None);

    std::fs::write(checkout.join("preview.png"), b"\x89PNG\r\n\x1a\nrest").unwrap();
    let preview = manager.list().await.plugins[0].preview_url.clone().unwrap();
    assert!(preview.starts_with("data:image/png;base64,"));
    std::fs::write(checkout.join("preview.png"), b"not a png").unwrap();
    assert_eq!(manager.list().await.plugins[0].preview_url, None);

    *manager.inner.catalog.lock().await = vec![PluginCatalogEntry {
        id: "alice.dusk".into(),
        name: "Dusk".into(),
        repo: "Alice/rencal-dusk".into(),
        description: "A newer Dusk".into(),
        tag: "v9.0.0".into(),
        contributions: vec![ContributionKind::Theme],
        preview_url: None,
        stars: 0,
        released_at: None,
    }];
    assert!(manager.list().await.plugins[0].update_version.is_none());
}

#[cfg(unix)]
#[tokio::test]
async fn reconcile_repoints_and_prunes_local_checkouts_without_touching_them() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let first = temp.path().join("first");
    let second = temp.path().join("second");
    write_local_checkout(&first);
    write_local_checkout(&second);
    let declarations_path = temp.path().join("config/plugins.toml");
    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec![first.display().to_string()],
        },
    )
    .unwrap();
    assert!(manager.reconcile().await.is_empty());

    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec![second.display().to_string()],
        },
    )
    .unwrap();
    assert!(manager.reconcile().await.is_empty());
    let link = temp.path().join("data/plugins/alice.dusk");
    assert_eq!(
        std::fs::canonicalize(&link).unwrap(),
        second.canonicalize().unwrap()
    );
    assert!(first.join(MANIFEST_FILE).is_file());

    save_plugins_file(&declarations_path, &PluginsFile::default()).unwrap();
    assert!(manager.reconcile().await.is_empty());
    assert!(std::fs::symlink_metadata(link).is_err());
    assert!(second.join(MANIFEST_FILE).is_file());
}

#[cfg(unix)]
#[tokio::test]
async fn local_checkout_shadows_managed_install_and_restores_locked_commit() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    manager.install("Alice/rencal-dusk").await.unwrap();
    let checkout = temp.path().join("checkout");
    write_local_checkout(&checkout);
    let declarations_path = temp.path().join("config/plugins.toml");
    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into(), checkout.display().to_string()],
        },
    )
    .unwrap();

    assert!(manager.reconcile().await.is_empty());
    let link = temp.path().join("data/plugins/alice.dusk");
    assert!(
        std::fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink()
    );
    let locks = load_plugin_lock_file(&temp.path().join("data/plugins.lock")).unwrap();
    assert_eq!(locks.plugins[0].commit, COMMIT_V1);
    assert_eq!(locks.local[0].id, "alice.dusk");

    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into()],
        },
    )
    .unwrap();
    assert!(manager.reconcile().await.is_empty());
    assert!(
        !std::fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink()
    );
    assert_eq!(
        std::fs::read_to_string(link.join("themes/dark.css")).unwrap(),
        "--background: #111;"
    );
    assert_eq!(
        downloader.request_count("/repos/Alice/rencal-dusk/releases/latest"),
        1
    );
    assert_eq!(
        downloader.request_count(&format!(
            "/Alice/rencal-dusk/{COMMIT_V1}/rencal-plugin.toml"
        )),
        2
    );
}

#[cfg(unix)]
#[tokio::test]
async fn repository_added_while_local_exists_records_lock_without_replacing_link() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader.clone());
    let checkout = temp.path().join("checkout");
    write_local_checkout(&checkout);
    let declarations_path = temp.path().join("config/plugins.toml");
    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec![checkout.display().to_string()],
        },
    )
    .unwrap();
    assert!(manager.reconcile().await.is_empty());

    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec![checkout.display().to_string(), "Alice/rencal-dusk".into()],
        },
    )
    .unwrap();
    assert!(manager.reconcile().await.is_empty());
    let requests = downloader.request_count("/repos/Alice/rencal-dusk/releases/latest");
    assert_eq!(requests, 1);
    assert!(manager.reconcile().await.is_empty());
    assert_eq!(
        downloader.request_count("/repos/Alice/rencal-dusk/releases/latest"),
        requests
    );
    assert_eq!(
        std::fs::canonicalize(temp.path().join("data/plugins/alice.dusk")).unwrap(),
        checkout.canonicalize().unwrap()
    );
    let listed = manager.list().await;
    assert_eq!(listed.plugins[0].repo.as_deref(), Some("Alice/rencal-dusk"));
    assert_eq!(listed.plugins[0].local_dir.as_deref(), checkout.to_str());
}

#[cfg(unix)]
#[tokio::test]
async fn install_refuses_a_locally_provided_id_and_uninstall_removes_it() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let checkout = temp.path().join("checkout");
    write_local_checkout(&checkout);
    let declarations_path = temp.path().join("config/plugins.toml");
    save_plugins_file(
        &declarations_path,
        &PluginsFile {
            plugins: vec![checkout.display().to_string()],
        },
    )
    .unwrap();
    assert!(manager.reconcile().await.is_empty());

    let error = manager.install("Alice/rencal-dusk").await.unwrap_err();
    assert_eq!(error.kind, PluginInstallErrorKind::InvalidInput);
    assert!(error.to_string().contains("provided by the local checkout"));
    manager.uninstall("alice.dusk").await.unwrap();
    assert!(
        load_plugins_file(&declarations_path)
            .unwrap()
            .plugins
            .is_empty()
    );
    assert!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .local
            .is_empty()
    );
    assert!(checkout.join(MANIFEST_FILE).is_file());
}

#[cfg(unix)]
#[tokio::test]
async fn invalid_local_declarations_are_listed_without_creating_links() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let missing = temp.path().join("missing");
    save_plugins_file(
        &temp.path().join("config/plugins.toml"),
        &PluginsFile {
            plugins: vec![missing.display().to_string()],
        },
    )
    .unwrap();

    assert_eq!(manager.reconcile().await.len(), 1);
    let listed = manager.list().await;
    assert_eq!(listed.errors.len(), 1);
    assert!(listed.errors[0].contains(missing.to_str().unwrap()));
    assert!(!temp.path().join("data/plugins/alice.dusk").exists());
}

#[cfg(unix)]
#[tokio::test]
async fn unlocked_manual_directory_blocks_a_local_checkout() {
    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let checkout = temp.path().join("checkout");
    write_local_checkout(&checkout);
    let manual = temp.path().join("data/plugins/alice.dusk");
    std::fs::create_dir_all(&manual).unwrap();
    std::fs::write(manual.join("keep.txt"), "manual").unwrap();
    save_plugins_file(
        &temp.path().join("config/plugins.toml"),
        &PluginsFile {
            plugins: vec![checkout.display().to_string()],
        },
    )
    .unwrap();

    let errors = manager.reconcile().await;
    assert_eq!(errors.len(), 1);
    assert!(errors[0].message.contains("remove it by hand"));
    assert_eq!(
        std::fs::read_to_string(manual.join("keep.txt")).unwrap(),
        "manual"
    );
    let listed = manager.list().await;
    assert!(
        listed
            .errors
            .iter()
            .any(|error| error.contains("remove it by hand"))
    );
    assert!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .local
            .is_empty()
    );
}

#[cfg(unix)]
#[test]
fn apply_local_rolls_back_filesystem_changes_when_lock_save_fails() {
    use std::os::unix::fs::symlink;

    let downloader = Arc::new(FixtureDownloader::new());
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    let packages = temp.path().join("data/plugins");
    std::fs::create_dir_all(packages.join("alice.dusk")).unwrap();
    std::fs::write(packages.join("alice.dusk/managed.txt"), "managed").unwrap();

    let old_bob = temp.path().join("old-bob");
    write_local_checkout_as(&old_bob, "bob.dawn");
    symlink(&old_bob, packages.join("bob.dawn")).unwrap();

    let alice = temp.path().join("alice");
    let bob = temp.path().join("bob");
    let carol = temp.path().join("carol");
    write_local_checkout_as(&alice, "alice.dusk");
    write_local_checkout_as(&bob, "bob.dawn");
    write_local_checkout_as(&carol, "carol.noon");
    let declarations = PluginsFile {
        plugins: vec![
            alice.display().to_string(),
            bob.display().to_string(),
            carol.display().to_string(),
        ],
    };
    let mut locks = PluginLockFile {
        plugins: vec![PluginLockEntry {
            id: "alice.dusk".into(),
            repo: "alice/rencal-dusk".into(),
            commit: COMMIT_V1.into(),
            tag: None,
            providers: Vec::new(),
            views: Vec::new(),
        }],
        local: vec![LocalLockEntry {
            id: "bob.dawn".into(),
            dir: old_bob.display().to_string(),
        }],
    };
    let previous_locks = locks.clone();
    std::fs::create_dir_all(&manager.inner.lock_path).unwrap();

    let errors = manager.apply_local(&declarations, &mut locks);

    assert_eq!(errors.len(), 1);
    assert_eq!(locks, previous_locks);
    assert_eq!(
        std::fs::read_to_string(packages.join("alice.dusk/managed.txt")).unwrap(),
        "managed"
    );
    assert_eq!(
        std::fs::canonicalize(packages.join("bob.dawn")).unwrap(),
        old_bob.canonicalize().unwrap()
    );
    assert!(std::fs::symlink_metadata(packages.join("carol.noon")).is_err());
    for checkout in [&alice, &bob, &carol, &old_bob] {
        assert!(checkout.join(MANIFEST_FILE).is_file());
    }
}

#[tokio::test]
async fn reconcile_does_not_prune_when_declarations_are_malformed() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();
    std::fs::write(temp.path().join("config/plugins.toml"), "plugins = [").unwrap();

    let errors = manager.reconcile().await;

    assert_eq!(errors.len(), 1);
    assert!(errors[0].message.contains("could not parse"));
    assert!(temp.path().join("data/plugins/alice.dusk").is_dir());
    assert_eq!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .plugins
            .len(),
        1
    );
}

fn assert_dusk_kept(temp: &tempfile::TempDir) {
    assert!(temp.path().join("data/plugins/alice.dusk").is_dir());
    assert_eq!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .plugins
            .len(),
        1
    );
}

#[tokio::test]
async fn reconcile_keeps_locked_plugins_when_declarations_are_missing() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();
    std::fs::remove_file(temp.path().join("config/plugins.toml")).unwrap();

    let errors = manager.reconcile().await;

    assert_eq!(errors.len(), 1);
    assert!(errors[0].message.contains("keeping 1 installed plugin"));
    assert_dusk_kept(&temp);
    assert_eq!(manager.list().await.errors, vec![errors[0].message.clone()]);
}

#[tokio::test]
async fn reconcile_keeps_locked_plugins_when_declarations_are_empty() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();

    for contents in ["", " \n\n", "# plugins = []\n"] {
        std::fs::write(temp.path().join("config/plugins.toml"), contents).unwrap();
        assert_eq!(manager.reconcile().await.len(), 1, "{contents:?}");
        assert_dusk_kept(&temp);
    }
}

#[cfg(unix)]
#[tokio::test]
async fn reconcile_reports_a_dangling_declarations_symlink() {
    use std::os::unix::fs::symlink;

    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();
    let declarations_path = temp.path().join("config/plugins.toml");
    let target = temp.path().join("dotfiles/plugins.toml");
    std::fs::remove_file(&declarations_path).unwrap();
    symlink(&target, &declarations_path).unwrap();

    let errors = manager.reconcile().await;

    assert_eq!(errors.len(), 1);
    assert!(errors[0].message.contains("broken symlink"));
    assert!(errors[0].message.contains(&target.display().to_string()));
    assert_dusk_kept(&temp);
}

#[tokio::test]
async fn reconcile_prunes_everything_for_an_explicit_empty_list() {
    let downloader = Arc::new(FixtureDownloader::new());
    serve_v1(&downloader);
    let temp = tempfile::tempdir().unwrap();
    let manager = manager(&temp, downloader);
    manager.install("Alice/rencal-dusk").await.unwrap();
    std::fs::write(temp.path().join("config/plugins.toml"), "plugins = []\n").unwrap();

    assert!(manager.reconcile().await.is_empty());
    assert!(!temp.path().join("data/plugins/alice.dusk").exists());
    assert!(
        load_plugin_lock_file(&temp.path().join("data/plugins.lock"))
            .unwrap()
            .plugins
            .is_empty()
    );
}
