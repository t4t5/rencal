//! GitHub-backed installation for plugin packages.
//!
//! Package files come from a pinned commit; provider binaries, and view files
//! the release attaches, come from the matching release's assets and are
//! verified against their sha256 digest.
//! Downloads are bounded and written to a staging directory. Package swaps,
//! declarations, and lockfile updates are serialized so a failed install or
//! update can put the previous state back before returning.

mod catalog;
mod github;
mod reconcile;
mod resolve;
mod stage;
#[cfg(test)]
mod tests;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nsh_core::element::JsObject;
use tokio::sync::Mutex;

use super::{
    Appearance, FontStyle, LockedProviderAsset, LockedViewAsset, MANIFEST_FILE, PluginDeclaration,
    PluginLockEntry, PluginLockFile, PluginManifest, PluginsFile, ProviderContribution,
    load_declared_plugins, load_plugin_lock_file, plugins_dir, plugins_file_path,
    plugins_lock_path, running_app_version, save_plugin_lock_file, save_plugins_file,
    scan_packages, validate_manifest, validate_package_id,
};
pub use catalog::{InstalledPlugin, InstalledPlugins, PluginCatalog, PluginCatalogEntry};
use github::{Downloader, GithubUrls, Repository};

const MANIFEST_LIMIT: usize = 128 * 1024;
const CSS_FILE_LIMIT: usize = 1024 * 1024;
const PACKAGE_LIMIT: usize = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PluginInstallErrorKind {
    InvalidInput,
    Network,
    RateLimited,
    MissingRelease,
    Incompatible,
    InvalidPackage,
    Configuration,
    Io,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PluginInstallError {
    pub kind: PluginInstallErrorKind,
    message: String,
}

impl PluginInstallError {
    fn new(kind: PluginInstallErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    fn invalid_package(message: impl Into<String>) -> Self {
        Self::new(PluginInstallErrorKind::InvalidPackage, message)
    }

    fn io(context: impl std::fmt::Display, error: impl std::fmt::Display) -> Self {
        Self::new(PluginInstallErrorKind::Io, format!("{context}: {error}"))
    }
}

impl std::fmt::Display for PluginInstallError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for PluginInstallError {}

#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
pub struct PluginThemeInspection {
    pub id: String,
    pub name: String,
    pub appearance: Appearance,
}

#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
pub struct PluginFontInspection {
    pub family: String,
    pub file: String,
    pub weight: u16,
    pub style: FontStyle,
}

#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
pub struct PluginProviderInspection {
    pub slug: String,
    pub name: String,
    /// This platform's release asset, or `None` when the release has none.
    pub asset: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
pub struct PluginViewInspection {
    pub id: String,
    pub name: String,
}

#[derive(Clone, Debug, Eq, PartialEq, JsObject)]
pub struct PluginInspection {
    pub id: String,
    pub name: String,
    pub description: String,
    pub repo: String,
    // The release tag, or the short commit for default-branch installs.
    pub version: String,
    pub min_rencal_version: String,
    pub compatible: bool,
    pub themes: Vec<PluginThemeInspection>,
    pub fonts: Vec<PluginFontInspection>,
    pub providers: Vec<PluginProviderInspection>,
    pub views: Vec<PluginViewInspection>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PluginReconcileError {
    pub package: String,
    pub message: String,
}

#[derive(Clone)]
pub struct PluginManager {
    inner: Arc<PluginManagerInner>,
}

struct PluginManagerInner {
    downloader: Arc<dyn Downloader>,
    urls: GithubUrls,
    targets: &'static [&'static str],
    declarations_path: PathBuf,
    lock_path: PathBuf,
    packages_dir: PathBuf,
    mutations: Mutex<()>,
    catalog: Mutex<Vec<PluginCatalogEntry>>,
}

struct ResolvedPackage {
    inspection: PluginInspection,
    manifest: PluginManifest,
    manifest_text: Vec<u8>,
    commit: String,
    tag: Option<String>,
    providers: Vec<ResolvedProvider>,
    /// View files the release attaches, installed instead of the commit's.
    views: Vec<LockedViewAsset>,
}

struct ResolvedProvider {
    contribution: ProviderContribution,
    /// This host's release asset, or `None` when the release has none.
    asset: Option<LockedProviderAsset>,
}

impl ResolvedPackage {
    fn set_providers(&mut self, providers: Vec<ResolvedProvider>) {
        self.inspection.providers = providers
            .iter()
            .map(|provider| PluginProviderInspection {
                slug: provider.contribution.slug.clone(),
                name: provider.contribution.name.clone(),
                asset: provider.asset.as_ref().map(|asset| asset.asset.clone()),
            })
            .collect();
        self.providers = providers;
    }

    fn lock_entry(&self, repository: &Repository) -> PluginLockEntry {
        PluginLockEntry {
            id: self.manifest.id.clone(),
            repo: repository.display.clone(),
            commit: self.commit.clone(),
            tag: self.tag.clone(),
            providers: self
                .providers
                .iter()
                .filter_map(|provider| provider.asset.clone())
                .collect(),
            views: self.views.clone(),
        }
    }
}

#[derive(Clone, Copy)]
enum DeclarationPolicy {
    Ensure,
    RequireExisting,
}

impl PluginManager {
    pub fn system() -> Result<Self, PluginInstallError> {
        let declarations_path = plugins_file_path().map_err(|error| {
            PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
        })?;
        let packages_dir = plugins_dir().map_err(|error| {
            PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
        })?;
        let lock_path = plugins_lock_path().map_err(|error| {
            PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
        })?;
        Self::new(declarations_path, lock_path, packages_dir)
    }

    fn with_downloader(
        declarations_path: PathBuf,
        lock_path: PathBuf,
        packages_dir: PathBuf,
        urls: GithubUrls,
        targets: &'static [&'static str],
        downloader: Arc<dyn Downloader>,
    ) -> Self {
        Self {
            inner: Arc::new(PluginManagerInner {
                downloader,
                urls,
                targets,
                declarations_path,
                lock_path,
                packages_dir,
                mutations: Mutex::new(()),
                catalog: Mutex::new(Vec::new()),
            }),
        }
    }

    /// Resolve and validate the latest stable release or default-branch commit.
    pub async fn inspect(&self, repo: &str) -> Result<PluginInspection, PluginInstallError> {
        let repository = Repository::parse(repo)?;
        Ok(self.resolve_latest(&repository).await?.inspection)
    }

    /// Install the latest package, or replace the installed package with it.
    pub async fn install(&self, repo: &str) -> Result<PluginInspection, PluginInstallError> {
        let repository = Repository::parse(repo)?;
        let _guard = self.inner.mutations.lock().await;
        let (declarations, locks) = self.load_state()?;
        let package = self.resolve_latest(&repository).await?;
        self.require_compatible(&package.inspection)?;
        self.require_installable(&package)?;
        self.install_resolved(
            &repository,
            package,
            declarations,
            locks,
            None,
            DeclarationPolicy::Ensure,
        )
        .await
    }

    /// Remove both the declaration and package directory. A missing directory
    /// is tolerated so a broken declaration can still be cleaned up.
    pub async fn uninstall(&self, id: &str) -> Result<(), PluginInstallError> {
        validate_package_id(id).map_err(|error| {
            PluginInstallError::new(PluginInstallErrorKind::InvalidInput, error.to_string())
        })?;
        let _guard = self.inner.mutations.lock().await;
        let (mut declarations, mut locks) = self.load_state()?;
        let previous_locks = locks.clone();
        let index = locks.plugins.iter().position(|entry| entry.id == id);
        let local_index = locks.local.iter().position(|entry| entry.id == id);
        let target = self.inner.packages_dir.join(id);
        if index.is_none() && local_index.is_none() && std::fs::symlink_metadata(&target).is_err() {
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::InvalidInput,
                format!("plugin {id:?} is not installed"),
            ));
        }
        std::fs::create_dir_all(&self.inner.packages_dir).map_err(|error| {
            PluginInstallError::io(
                format!("could not create {}", self.inner.packages_dir.display()),
                error,
            )
        })?;
        let backup = tempfile::Builder::new()
            .prefix(".rencal-uninstall-")
            .tempdir_in(&self.inner.packages_dir)
            .map_err(|error| PluginInstallError::io("could not create uninstall backup", error))?;
        let backup_package = backup.path().join("package");
        let moved = if std::fs::symlink_metadata(&target).is_ok() {
            std::fs::rename(&target, &backup_package).map_err(|error| {
                PluginInstallError::io(format!("could not remove plugin {id:?}"), error)
            })?;
            true
        } else {
            false
        };

        if let Some(index) = index {
            let entry = locks.plugins.remove(index);
            declarations
                .plugins
                .retain(|repo| !repo.eq_ignore_ascii_case(&entry.repo));
        }
        if let Some(index) = local_index {
            let entry = locks.local.remove(index);
            declarations.plugins.retain(|value| {
                PluginDeclaration::parse(value)
                    .ok()
                    .is_none_or(|declaration| match declaration {
                        PluginDeclaration::Local(path) => path != Path::new(&entry.dir),
                        PluginDeclaration::Repository(_) => true,
                    })
            });
        }
        if let Err(error) = save_plugin_lock_file(&self.inner.lock_path, &locks) {
            if moved {
                let _ = std::fs::rename(&backup_package, &target);
            }
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Configuration,
                error.to_string(),
            ));
        }
        if let Err(error) = save_plugins_file(&self.inner.declarations_path, &declarations) {
            let _ = save_plugin_lock_file(&self.inner.lock_path, &previous_locks);
            if moved {
                let _ = std::fs::rename(&backup_package, &target);
            }
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Configuration,
                error.to_string(),
            ));
        }
        Ok(())
    }

    pub(crate) fn declarations_path(&self) -> &Path {
        &self.inner.declarations_path
    }

    fn load_state(&self) -> Result<(PluginsFile, PluginLockFile), PluginInstallError> {
        let (declarations, locks) = self.load_declared_state()?;
        Ok((declarations.unwrap_or_default(), locks))
    }

    /// Like `load_state`, but `None` means plugins.toml declares nothing yet.
    fn load_declared_state(
        &self,
    ) -> Result<(Option<PluginsFile>, PluginLockFile), PluginInstallError> {
        let declarations =
            load_declared_plugins(&self.inner.declarations_path).map_err(|error| {
                PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
            })?;
        let locks = load_plugin_lock_file(&self.inner.lock_path).map_err(|error| {
            PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
        })?;
        Ok((declarations, locks))
    }

    /// Explains why locked packages survive a missing or empty plugins.toml.
    fn undeclared_warning(&self, locks: &PluginLockFile) -> Option<String> {
        let ids: HashSet<_> = locks
            .plugins
            .iter()
            .map(|entry| &entry.id)
            .chain(locks.local.iter().map(|entry| &entry.id))
            .collect();
        if ids.is_empty() {
            return None;
        }
        let count = ids.len();
        let noun = if count == 1 { "plugin" } else { "plugins" };
        Some(format!(
            "{} is missing or has no plugins list; keeping {count} installed {noun}. Set `plugins = []` to remove them.",
            self.inner.declarations_path.display()
        ))
    }

    fn require_compatible(&self, inspection: &PluginInspection) -> Result<(), PluginInstallError> {
        if inspection.compatible {
            return Ok(());
        }
        Err(PluginInstallError::new(
            PluginInstallErrorKind::Incompatible,
            format!(
                "{} requires renCal {} or newer",
                inspection.name, inspection.min_rencal_version
            ),
        ))
    }

    /// Providers without an asset for this host are skipped, which can leave
    /// nothing to install.
    fn require_installable(&self, package: &ResolvedPackage) -> Result<(), PluginInstallError> {
        if !package.manifest.contributes.themes.is_empty()
            || !package.manifest.contributes.views.is_empty()
            || package
                .providers
                .iter()
                .any(|provider| provider.asset.is_some())
        {
            return Ok(());
        }
        let provider = &package
            .providers
            .first()
            .expect("validated manifests contribute a theme, view or provider")
            .contribution;
        let message = if self.inner.targets.is_empty() {
            "provider plugins are not supported on this platform".into()
        } else {
            format!(
                "{} has no release asset for this platform ({})",
                provider.name,
                self.inner.targets.join(", ")
            )
        };
        Err(PluginInstallError::new(
            PluginInstallErrorKind::Incompatible,
            message,
        ))
    }

    /// Accounts and provider storage key on the slug, so it has one owner.
    fn require_unique_providers(
        &self,
        manifest: &PluginManifest,
    ) -> Result<(), PluginInstallError> {
        let installed = scan_packages(&self.inner.packages_dir, None);
        for provider in &manifest.contributes.providers {
            if let Some(other) = installed.packages.iter().find(|package| {
                package.id != manifest.id
                    && package
                        .providers
                        .iter()
                        .any(|installed| installed.slug == provider.slug)
            }) {
                return Err(PluginInstallError::new(
                    PluginInstallErrorKind::InvalidInput,
                    format!(
                        "the {:?} provider is already installed by {} ({}); uninstall it first",
                        provider.slug, other.name, other.id
                    ),
                ));
            }
        }
        Ok(())
    }

    async fn install_resolved(
        &self,
        repository: &Repository,
        package: ResolvedPackage,
        mut declarations: PluginsFile,
        mut locks: PluginLockFile,
        expected_id: Option<&str>,
        declaration_policy: DeclarationPolicy,
    ) -> Result<PluginInspection, PluginInstallError> {
        if expected_id.is_some_and(|id| id != package.manifest.id) {
            return Err(PluginInstallError::invalid_package(
                "resolved package id changed while installing",
            ));
        }
        self.require_unique_providers(&package.manifest)?;
        std::fs::create_dir_all(&self.inner.packages_dir).map_err(|error| {
            PluginInstallError::io(
                format!("could not create {}", self.inner.packages_dir.display()),
                error,
            )
        })?;
        let staging = tempfile::Builder::new()
            .prefix(".rencal-install-")
            .tempdir_in(&self.inner.packages_dir)
            .map_err(|error| PluginInstallError::io("could not create install staging", error))?;
        self.write_staged_package(staging.path(), repository, &package)
            .await?;

        // A hand edit can remove the declaration while the package downloads.
        // Reload immediately before committing so reconciliation never writes
        // that stale declaration back or installs an unwanted package.
        if matches!(declaration_policy, DeclarationPolicy::RequireExisting) {
            (declarations, locks) = self.load_state()?;
            if !declarations
                .plugins
                .iter()
                .any(|repo| repo.eq_ignore_ascii_case(&repository.display))
            {
                return Ok(package.inspection);
            }
            if let Some(existing) = locks.plugins.iter().find(|entry| {
                entry.id == package.manifest.id
                    && !entry.repo.eq_ignore_ascii_case(&repository.display)
            }) {
                return Err(PluginInstallError::invalid_package(format!(
                    "plugin id {:?} is already managed by repository {:?}",
                    package.manifest.id, existing.repo
                )));
            }
        }

        if let Some(local) = locks
            .local
            .iter()
            .find(|entry| entry.id == package.manifest.id)
        {
            if matches!(declaration_policy, DeclarationPolicy::Ensure) {
                return Err(PluginInstallError::new(
                    PluginInstallErrorKind::InvalidInput,
                    format!(
                        "plugin id {:?} is provided by the local checkout at {}; remove that line from plugins.toml to install from GitHub",
                        package.manifest.id, local.dir
                    ),
                ));
            }

            let entry = package.lock_entry(repository);
            if let Some(existing) = locks
                .plugins
                .iter_mut()
                .find(|existing| existing.id == entry.id)
            {
                *existing = entry;
            } else {
                locks.plugins.push(entry);
            }
            save_plugin_lock_file(&self.inner.lock_path, &locks).map_err(|error| {
                PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
            })?;
            return Ok(package.inspection);
        }

        let target = self.inner.packages_dir.join(&package.manifest.id);
        let backup = tempfile::Builder::new()
            .prefix(".rencal-update-")
            .tempdir_in(&self.inner.packages_dir)
            .map_err(|error| PluginInstallError::io("could not create update backup", error))?;
        let backup_package = backup.path().join("package");
        let had_previous = if target.exists() {
            std::fs::rename(&target, &backup_package).map_err(|error| {
                PluginInstallError::io(
                    format!("could not stage old plugin {:?}", package.manifest.id),
                    error,
                )
            })?;
            true
        } else {
            false
        };

        if let Err(error) = std::fs::rename(staging.path(), &target) {
            if had_previous {
                let _ = std::fs::rename(&backup_package, &target);
            }
            return Err(PluginInstallError::io(
                format!("could not install plugin {:?}", package.manifest.id),
                error,
            ));
        }

        let previous_locks = locks.clone();
        let entry = package.lock_entry(repository);
        let replaced_repo = locks
            .plugins
            .iter()
            .find(|existing| existing.id == entry.id)
            .map(|existing| existing.repo.clone());
        if let Some(existing) = locks
            .plugins
            .iter_mut()
            .find(|existing| existing.id == entry.id)
        {
            *existing = entry;
        } else {
            locks.plugins.push(entry);
        }
        if matches!(declaration_policy, DeclarationPolicy::Ensure) {
            if let Some(replaced_repo) = replaced_repo
                && !replaced_repo.eq_ignore_ascii_case(&repository.display)
            {
                declarations
                    .plugins
                    .retain(|repo| !repo.eq_ignore_ascii_case(&replaced_repo));
            }
            if !declarations
                .plugins
                .iter()
                .any(|repo| repo.eq_ignore_ascii_case(&repository.display))
            {
                declarations.plugins.push(repository.display.clone());
            }
        }
        if let Err(error) = save_plugin_lock_file(&self.inner.lock_path, &locks) {
            let _ = remove_path(&target);
            if had_previous {
                let _ = std::fs::rename(&backup_package, &target);
            }
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Configuration,
                error.to_string(),
            ));
        }
        if matches!(declaration_policy, DeclarationPolicy::Ensure)
            && let Err(error) = save_plugins_file(&self.inner.declarations_path, &declarations)
        {
            let _ = save_plugin_lock_file(&self.inner.lock_path, &previous_locks);
            let _ = remove_path(&target);
            if had_previous {
                let _ = std::fs::rename(&backup_package, &target);
            }
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Configuration,
                error.to_string(),
            ));
        }
        Ok(package.inspection)
    }
}

fn read_local_manifest(dir: &Path) -> Result<PluginManifest, PluginInstallError> {
    if !dir.is_dir() {
        return Err(PluginInstallError::new(
            PluginInstallErrorKind::Configuration,
            format!("local plugin directory {} does not exist", dir.display()),
        ));
    }
    let path = dir.join(MANIFEST_FILE);
    let contents = std::fs::read_to_string(&path).map_err(|error| {
        PluginInstallError::new(
            PluginInstallErrorKind::Configuration,
            format!("could not read {}: {error}", path.display()),
        )
    })?;
    validate_manifest(&contents, running_app_version().as_ref()).map_err(|error| {
        PluginInstallError::new(
            PluginInstallErrorKind::Configuration,
            format!("invalid local plugin manifest {}: {error}", path.display()),
        )
    })
}

/// Validate a GitHub repository reference and return its canonical owner/name form.
pub(crate) fn normalize_repository(value: &str) -> Result<String, PluginInstallError> {
    Repository::parse(value).map(|repository| repository.display)
}

fn remove_path(path: &Path) -> std::io::Result<()> {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_dir() => std::fs::remove_dir_all(path),
        Ok(_) => std::fs::remove_file(path),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}
