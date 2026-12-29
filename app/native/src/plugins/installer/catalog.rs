//! The installed plugin list and the cached directory from rencal.org.

use std::io::Read;
use std::path::Path;

use nsh_core::element::JsObject;
use reqwest::Url;
use semver::Version;
use serde::{Deserialize, Serialize};

use crate::plugins::storage::validate_manifest_owner_for_id;
use crate::plugins::{
    ContributionKind, PluginDeclaration, PluginLockFile, PluginsFile, running_app_version,
    scan_packages, validate_package_id,
};

use super::resolve::display_version;
use super::{
    PACKAGE_LIMIT, PluginInstallError, PluginInstallErrorKind, PluginManager, Repository,
    read_local_manifest,
};

/// Local previews travel inline on every plugin list, so stay well below the catalog's 10 MiB.
const LOCAL_PREVIEW_LIMIT: usize = 4 * 1024 * 1024;
const CATALOG_URL: &str = "https://rencal.org/plugins.json";

#[derive(Clone, Debug, JsObject)]
pub struct InstalledPlugin {
    pub id: String,
    pub name: String,
    /// From the installed manifest, for plugins the catalog doesn't list.
    pub description: Option<String>,
    pub contributions: Vec<ContributionKind>,
    /// Local checkouts only: their `preview.png` as a `data:` URL.
    pub preview_url: Option<String>,
    pub repo: Option<String>,
    pub local_dir: Option<String>,
    pub version: Option<String>,
    pub update_version: Option<String>,
    pub error: Option<String>,
}

#[derive(Clone, Debug, JsObject)]
pub struct InstalledPlugins {
    pub plugins: Vec<InstalledPlugin>,
    pub errors: Vec<String>,
}

/// The catalog is a JSON array. Extra indexer metadata is ignored by the app.
#[derive(Clone, Debug, Deserialize, Serialize, JsObject)]
pub struct PluginCatalogEntry {
    pub id: String,
    pub name: String,
    pub repo: String,
    pub description: String,
    // The release tag, or the default-branch commit for unreleased themes.
    pub tag: String,
    #[serde(default, deserialize_with = "deserialize_contributions")]
    pub contributions: Vec<ContributionKind>,
    #[serde(default, deserialize_with = "deserialize_preview_url")]
    pub preview_url: Option<String>,
    #[serde(default)]
    pub stars: u32,
    #[serde(default)]
    pub released_at: Option<String>,
}

/// Kinds added by a newer indexer are dropped rather than hiding the plugin.
fn deserialize_contributions<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Vec<ContributionKind>, D::Error> {
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|kind| ContributionKind::deserialize(kind).ok())
        .collect())
}

/// Preview metadata is optional: bad values must never hide an installable plugin.
fn deserialize_preview_url<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(value
        .as_str()
        .filter(|url| {
            url.strip_prefix("https://rencal.org/plugin-previews/")
                .and_then(|filename| filename.strip_suffix(".png"))
                .is_some_and(|hash| {
                    hash.len() == 64
                        && hash
                            .bytes()
                            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
                })
        })
        .map(str::to_owned))
}

#[derive(Clone, Debug, JsObject)]
pub struct PluginCatalog {
    pub plugins: Vec<PluginCatalogEntry>,
    pub error: Option<String>,
}

impl PluginManager {
    /// Include missing/broken declarations and manually placed packages, offline.
    pub async fn list(&self) -> InstalledPlugins {
        let _guard = self.inner.mutations.lock().await;
        let mut errors = Vec::new();
        let (declarations, locks) = self.load_declared_state().unwrap_or_else(|error| {
            errors.push(error.to_string());
            (Some(PluginsFile::default()), PluginLockFile::default())
        });
        let declarations = declarations.unwrap_or_else(|| {
            errors.extend(self.undeclared_warning(&locks));
            PluginsFile::default()
        });
        let scan = scan_packages(&self.inner.packages_dir, running_app_version().as_ref());
        let parsed = declarations.declarations().unwrap_or_default();
        for repo in parsed.iter().filter_map(|declaration| match declaration {
            PluginDeclaration::Repository(repo) => Some(repo),
            PluginDeclaration::Local(_) => None,
        }) {
            if !locks
                .plugins
                .iter()
                .any(|entry| entry.repo.eq_ignore_ascii_case(repo))
            {
                errors.push(format!(
                    "Plugin repository {repo:?} has not been resolved. Re-save plugins.toml while online to install it."
                ));
            }
        }
        let mut plugins: Vec<_> = locks
            .plugins
            .iter()
            .filter(|entry| {
                declarations
                    .plugins
                    .iter()
                    .any(|repo| repo.eq_ignore_ascii_case(&entry.repo))
            })
            .cloned()
            .map(|entry| InstalledPlugin {
                version: Some(display_version(entry.reference())),
                name: entry.id.clone(),
                id: entry.id,
                repo: Some(entry.repo),
                local_dir: None,
                update_version: None,
                description: None,
                contributions: Vec::new(),
                preview_url: None,
                error: Some(
                    "Package files are missing. Install the repository again to restore it.".into(),
                ),
            })
            .collect();
        for package in scan.packages {
            let contributions = [
                (!package.themes.is_empty()).then_some(ContributionKind::Theme),
                (!package.providers.is_empty()).then_some(ContributionKind::Provider),
                (!package.views.is_empty()).then_some(ContributionKind::View),
            ]
            .into_iter()
            .flatten()
            .collect();
            if let Some(row) = plugins.iter_mut().find(|row| row.id == package.id) {
                row.name = package.name;
                row.description = Some(package.description);
                row.contributions = contributions;
                row.error = None;
            } else {
                plugins.push(InstalledPlugin {
                    id: package.id,
                    name: package.name,
                    description: Some(package.description),
                    contributions,
                    preview_url: None,
                    repo: None,
                    local_dir: None,
                    version: None,
                    update_version: None,
                    error: None,
                });
            }
        }
        for error in scan.errors {
            if let Some(row) = plugins.iter_mut().find(|row| row.id == error.package) {
                row.error = Some(error.message);
            } else if validate_package_id(&error.package).is_ok() {
                plugins.push(InstalledPlugin {
                    name: error.package.clone(),
                    id: error.package,
                    description: None,
                    contributions: Vec::new(),
                    preview_url: None,
                    repo: None,
                    local_dir: None,
                    version: None,
                    update_version: None,
                    error: Some(error.message),
                });
            } else {
                errors.push(format!("{}: {}", error.package, error.message));
            }
        }
        for entry in &locks.local {
            let preview_url = local_preview_data_url(Path::new(&entry.dir));
            if let Some(row) = plugins.iter_mut().find(|row| row.id == entry.id) {
                row.local_dir = Some(entry.dir.clone());
                row.preview_url = preview_url;
                if row
                    .error
                    .as_deref()
                    .is_some_and(|error| error.starts_with("Package files are missing."))
                {
                    row.error = None;
                }
            } else {
                plugins.push(InstalledPlugin {
                    id: entry.id.clone(),
                    name: entry.id.clone(),
                    description: None,
                    contributions: Vec::new(),
                    preview_url,
                    repo: None,
                    local_dir: Some(entry.dir.clone()),
                    version: None,
                    update_version: None,
                    error: None,
                });
            }
        }
        self.append_local_declaration_errors(&parsed, &locks, &mut errors);

        let catalog = self.inner.catalog.lock().await;
        for row in &mut plugins {
            if row.local_dir.is_some() {
                continue;
            }
            let Some(installed) = locks.plugins.iter().find(|entry| {
                entry.id == row.id
                    && row
                        .repo
                        .as_ref()
                        .is_some_and(|repo| repo.eq_ignore_ascii_case(&entry.repo))
            }) else {
                continue;
            };
            row.update_version = catalog
                .iter()
                .find(|entry| {
                    entry.id == installed.id
                        && entry.repo.eq_ignore_ascii_case(&installed.repo)
                        && is_update(&entry.tag, installed.reference())
                })
                .map(|entry| display_version(&entry.tag));
        }
        plugins.sort_by_key(|row| row.name.to_lowercase());
        InstalledPlugins { plugins, errors }
    }

    fn append_local_declaration_errors(
        &self,
        declarations: &[PluginDeclaration],
        locks: &PluginLockFile,
        errors: &mut Vec<String>,
    ) {
        for dir in declarations
            .iter()
            .filter_map(|declaration| match declaration {
                PluginDeclaration::Local(path) => Some(path),
                PluginDeclaration::Repository(_) => None,
            })
        {
            let manifest = match read_local_manifest(dir) {
                Ok(manifest) => manifest,
                Err(error) => {
                    errors.push(format!("Local plugin {}: {error}", dir.display()));
                    continue;
                }
            };
            let target = self.inner.packages_dir.join(&manifest.id);
            if let Ok(metadata) = std::fs::symlink_metadata(&target)
                && !metadata.file_type().is_symlink()
                && !locks.plugins.iter().any(|entry| entry.id == manifest.id)
            {
                errors.push(format!(
                    "{} is an unmanaged plugin directory; remove it by hand before using the local checkout at {}",
                    target.display(),
                    dir.display()
                ));
            }
        }
    }

    /// Fetch through the backend: the UI has no network capability.
    /// Keep the last successful catalog for this process if refresh fails.
    pub async fn catalog(&self) -> PluginCatalog {
        let result = self.fetch_catalog().await;
        let mut cached = self.inner.catalog.lock().await;
        let error = match result {
            Ok(entries) => {
                *cached = entries;
                None
            }
            Err(error) => Some(error.to_string()),
        };
        let plugins = cached.clone();
        PluginCatalog { plugins, error }
    }

    async fn fetch_catalog(&self) -> Result<Vec<PluginCatalogEntry>, PluginInstallError> {
        let response = self
            .inner
            .downloader
            .get(Url::parse(CATALOG_URL).expect("catalog URL"), PACKAGE_LIMIT)
            .await?;
        if !response.status.is_success() {
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Network,
                format!("Plugin catalog is unavailable (HTTP {}).", response.status),
            ));
        }
        let mut entries: Vec<PluginCatalogEntry> = serde_json::from_slice(&response.bytes)
            .map_err(|error| {
                PluginInstallError::invalid_package(format!("Invalid plugin catalog: {error}"))
            })?;
        let mut ids = std::collections::HashSet::new();
        for entry in &entries {
            validate_package_id(&entry.id)
                .map_err(|error| PluginInstallError::invalid_package(error.to_string()))?;
            let repo = Repository::parse(&entry.repo)?;
            validate_manifest_owner_for_id(&entry.id, &repo.owner)
                .map_err(|error| PluginInstallError::invalid_package(error.to_string()))?;
            if entry.name.trim().is_empty() || entry.tag.trim().is_empty() || !ids.insert(&entry.id)
            {
                return Err(PluginInstallError::invalid_package(
                    "Invalid or duplicate catalog entry",
                ));
            }
        }
        entries.sort_by_key(|entry| entry.name.to_lowercase());
        Ok(entries)
    }
}

/// Semantic release tags only update forwards, so a catalog that lags behind
/// a fresh install does not offer a downgrade. Other references update
/// whenever they differ.
fn is_update(latest: &str, installed: &str) -> bool {
    let semantic = |tag: &str| Version::parse(tag.strip_prefix('v').unwrap_or(tag)).ok();
    match (semantic(latest), semantic(installed)) {
        (Some(latest), Some(installed)) => latest.cmp_precedence(&installed).is_gt(),
        _ => latest != installed,
    }
}

/// A local checkout's `preview.png` as a `data:` URL. Installed packages have
/// no preview; the catalog hosts theirs.
fn local_preview_data_url(dir: &Path) -> Option<String> {
    use base64::Engine;

    let mut bytes = Vec::new();
    std::fs::File::open(dir.join("preview.png"))
        .ok()?
        .take(LOCAL_PREVIEW_LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() <= LOCAL_PREVIEW_LIMIT && bytes.starts_with(b"\x89PNG\r\n\x1a\n")).then(|| {
        format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        )
    })
}
