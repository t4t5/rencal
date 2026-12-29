//! Discover bundled, plugin and PATH providers and their display metadata.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use caldir_core::ProviderRegistry;
use nsh_core::element::JsObject;

use crate::plugins;

/// Where renCal finds provider binaries besides `PATH`.
#[derive(Clone, Debug, Default)]
pub struct ProviderDirs {
    /// Shipped with this build.
    pub bundled: Option<PathBuf>,
    /// Installed plugin packages; each contributes its `bin/`.
    pub plugins: Option<PathBuf>,
}

/// A provider renCal can run, and what to show for it.
#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
pub struct ProviderInfo {
    pub slug: String,
    /// From the manifest of a plugin contributing `slug`.
    pub name: Option<String>,
    /// That plugin's icon as a `data:image/svg+xml;base64,...` URL.
    pub icon: Option<String>,
    /// Where the binary renCal runs comes from.
    pub source: ProviderSource,
    /// A `PATH` binary with this slug exists, so the caldir CLI can sync it too.
    pub on_path: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
#[prop(tag = "kind")]
pub enum ProviderSource {
    Bundled,
    Plugin { id: String },
    Path,
}

impl ProviderDirs {
    pub(crate) fn system() -> Self {
        Self {
            bundled: Some(bundled_providers_dir()),
            plugins: plugins::plugins_dir().ok(),
        }
    }

    pub(super) fn scan(&self) -> (ProviderRegistry, Vec<ProviderInfo>) {
        self.scan_over(ProviderRegistry::from_system_path())
    }

    /// Precedence is bundled > plugin > `PATH`: renCal runs the binaries it
    /// shipped or pinned, so the icon shown matches the binary running.
    fn scan_over(&self, mut providers: ProviderRegistry) -> (ProviderRegistry, Vec<ProviderInfo>) {
        let on_path: HashSet<String> = slugs(&providers).collect();
        let mut sources: BTreeMap<String, ProviderSource> = on_path
            .iter()
            .map(|slug| (slug.clone(), ProviderSource::Path))
            .collect();

        let mut packages = Vec::new();
        if let Some(root) = &self.plugins {
            packages =
                plugins::scan_packages(root, plugins::running_app_version().as_ref()).packages;
            for (package, dir) in plugins::provider_dirs(root, &packages) {
                let source = ProviderSource::Plugin {
                    id: package.id.clone(),
                };
                layer(&mut providers, &mut sources, &dir, source);
            }
        }
        if let Some(dir) = &self.bundled {
            layer(&mut providers, &mut sources, dir, ProviderSource::Bundled);
        }

        // Metadata applies whichever binary runs: a local checkout without
        // `bin/` still names and draws the `PATH` binary.
        let infos = sources
            .into_iter()
            .map(|(slug, source)| {
                let contribution = packages
                    .iter()
                    .flat_map(|package| &package.providers)
                    .find(|provider| provider.slug == slug);
                ProviderInfo {
                    name: contribution.map(|provider| provider.name.clone()),
                    icon: contribution
                        .and_then(|provider| provider.icon.as_deref())
                        .and_then(plugins::provider_icon_data_url),
                    source,
                    on_path: on_path.contains(&slug),
                    slug,
                }
            })
            .collect();
        (providers, infos)
    }
}

fn slugs(providers: &ProviderRegistry) -> impl Iterator<Item = String> + '_ {
    providers.slugs().into_iter().map(|slug| slug.to_string())
}

/// Adds `dir`'s providers over `providers`, recording `source` for each.
fn layer(
    providers: &mut ProviderRegistry,
    sources: &mut BTreeMap<String, ProviderSource>,
    dir: &Path,
    source: ProviderSource,
) {
    let mut found = ProviderRegistry::new();
    found.add_from_dir(dir);
    for slug in slugs(&found) {
        sources.insert(slug, source.clone());
    }
    providers.add_from_dir(dir);
}

/// Providers shipped with this build: next to the binary when packaged, where
/// `just providers` downloads them in development.
fn bundled_providers_dir() -> PathBuf {
    #[cfg(debug_assertions)]
    return PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("providers");
    #[cfg(not(debug_assertions))]
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join("providers")))
        .unwrap_or_else(|| PathBuf::from("providers"))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use caldir_core::Caldir;
    use tempfile::TempDir;

    /// Stands in for `PATH`, bundled and plugin directories in one temp dir.
    struct ProviderFixture {
        tmp: TempDir,
        dirs: ProviderDirs,
    }

    impl ProviderFixture {
        fn new() -> Self {
            let tmp = TempDir::new().unwrap();
            let dirs = ProviderDirs {
                bundled: Some(tmp.path().join("bundled")),
                plugins: Some(tmp.path().join("plugins")),
            };
            Self { tmp, dirs }
        }

        fn binary(dir: &Path, slug: &str) -> PathBuf {
            use std::os::unix::fs::PermissionsExt;

            std::fs::create_dir_all(dir).unwrap();
            let binary = dir.join(format!("caldir-provider-{slug}"));
            std::fs::write(&binary, "#!/bin/sh\n").unwrap();
            std::fs::set_permissions(&binary, std::fs::Permissions::from_mode(0o755)).unwrap();
            binary
        }

        fn on_path(&self, slug: &str) -> PathBuf {
            Self::binary(&self.tmp.path().join("path"), slug)
        }

        fn bundled(&self, slug: &str) -> PathBuf {
            Self::binary(self.dirs.bundled.as_ref().unwrap(), slug)
        }

        /// Installs a plugin package contributing `slug`.
        fn plugin(&self, slug: &str) -> PathBuf {
            let package = self.package(slug);
            std::fs::create_dir_all(package.join("icons")).unwrap();
            std::fs::write(package.join("icons/icon.svg"), ICON).unwrap();
            std::fs::write(
                package.join(plugins::MANIFEST_FILE),
                format!(
                    r#"id = "alice.{slug}"
name = "{slug}"
description = "A provider"
min_rencal_version = "0.8.0"

[[contributes.providers]]
slug = "{slug}"
name = "{slug} plugin"
icon = "icons/icon.svg"
bin = "caldir-provider-{slug}-{{target}}.tar.gz"
"#
                ),
            )
            .unwrap();
            Self::binary(&package.join("bin"), slug)
        }

        fn package(&self, slug: &str) -> PathBuf {
            self.dirs
                .plugins
                .as_ref()
                .unwrap()
                .join(format!("alice.{slug}"))
        }

        /// Layers `self.dirs` over the fake `PATH`.
        fn scan(&self) -> (ProviderRegistry, Vec<ProviderInfo>) {
            let mut path = ProviderRegistry::new();
            path.add_from_dir(self.tmp.path().join("path"));
            self.dirs.scan_over(path)
        }

        fn caldir(&self) -> Caldir {
            let mut caldir = Caldir::load_from(self.tmp.path().join("config.toml")).unwrap();
            caldir.set_providers(self.scan().0);
            caldir
        }

        fn infos(&self) -> Vec<ProviderInfo> {
            self.scan().1
        }
    }

    const ICON: &str = r#"<svg xmlns="http://www.w3.org/2000/svg"/>"#;

    /// The binary `slug` runs. caldir-core keeps it private; `Debug` shows it.
    fn resolved(caldir: &Caldir, slug: &str) -> Option<String> {
        caldir
            .provider(&caldir_core::ProviderSlug::from(slug))
            .ok()
            .map(|provider| format!("{provider:?}"))
    }

    fn resolves_to(caldir: &Caldir, slug: &str, binary: &Path) -> bool {
        resolved(caldir, slug).is_some_and(|debug| debug.contains(&format!("{binary:?}")))
    }

    #[test]
    fn providers_resolve_bundled_then_plugin_then_path() {
        let fixture = ProviderFixture::new();
        fixture.on_path("tuta");
        let plugin_tuta = fixture.plugin("tuta");
        fixture.on_path("hooli");
        fixture.plugin("hooli");
        let bundled_hooli = fixture.bundled("hooli");
        let path_only = fixture.on_path("etesync");

        let caldir = fixture.caldir();

        assert!(resolves_to(&caldir, "tuta", &plugin_tuta));
        assert!(resolves_to(&caldir, "hooli", &bundled_hooli));
        assert!(resolves_to(&caldir, "etesync", &path_only));
    }

    #[test]
    fn uninstalling_a_plugin_falls_back_to_path() {
        let fixture = ProviderFixture::new();
        let path_tuta = fixture.on_path("tuta");
        let plugin_tuta = fixture.plugin("tuta");
        fixture.plugin("hooli");
        assert!(resolves_to(&fixture.caldir(), "tuta", &plugin_tuta));

        std::fs::remove_dir_all(fixture.package("tuta")).unwrap();
        std::fs::remove_dir_all(fixture.package("hooli")).unwrap();

        let caldir = fixture.caldir();
        assert!(resolves_to(&caldir, "tuta", &path_tuta));
        assert_eq!(resolved(&caldir, "hooli"), None);
    }

    #[test]
    fn provider_infos_report_source_path_and_plugin_metadata() {
        use base64::Engine;

        let fixture = ProviderFixture::new();
        fixture.on_path("tuta");
        fixture.plugin("tuta");
        fixture.plugin("hooli");
        fixture.bundled("caldav");
        fixture.on_path("etesync");
        let icon = format!(
            "data:image/svg+xml;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(ICON)
        );
        let plugin = |slug: &str, on_path| ProviderInfo {
            slug: slug.into(),
            name: Some(format!("{slug} plugin")),
            icon: Some(icon.clone()),
            source: ProviderSource::Plugin {
                id: format!("alice.{slug}"),
            },
            on_path,
        };
        let plain = |slug: &str, source, on_path| ProviderInfo {
            slug: slug.into(),
            name: None,
            icon: None,
            source,
            on_path,
        };

        assert_eq!(
            fixture.infos(),
            [
                plain("caldav", ProviderSource::Bundled, false),
                plain("etesync", ProviderSource::Path, true),
                plugin("hooli", false),
                plugin("tuta", true),
            ]
        );
    }

    #[test]
    fn plugins_without_a_binary_still_describe_the_path_binary() {
        let fixture = ProviderFixture::new();
        fixture.on_path("tuta");
        // A local checkout without `bin/`.
        let local = fixture.plugin("tuta");
        std::fs::remove_file(local).unwrap();

        let infos = fixture.infos();

        assert_eq!(infos.len(), 1);
        assert_eq!(infos[0].slug, "tuta");
        assert_eq!(infos[0].source, ProviderSource::Path);
        assert_eq!(infos[0].name, Some("tuta plugin".into()));
        assert!(infos[0].icon.is_some());
        assert!(infos[0].on_path);
    }
}
