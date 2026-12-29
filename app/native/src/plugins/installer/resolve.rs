//! Resolve a release or locked commit to its manifest and the assets for this host.

use std::collections::HashSet;

use semver::Version;
use serde::Deserialize;

use crate::plugins::{
    LockedProviderAsset, LockedViewAsset, MANIFEST_FILE, PluginLockEntry, PluginManifest,
    ProviderContribution, SCRIPT_FILE_LIMIT, release_asset_sha256, running_app_version,
    validate_manifest, validate_manifest_owner, view_asset_name,
};

use super::github::MissingResponse;
use super::{
    MANIFEST_LIMIT, PluginFontInspection, PluginInspection, PluginInstallError,
    PluginInstallErrorKind, PluginManager, PluginThemeInspection, PluginViewInspection, Repository,
    ResolvedPackage, ResolvedProvider,
};

const RELEASE_RESPONSE_LIMIT: usize = 1024 * 1024;

/// Release targets this host can run, most preferred first. Static musl builds
/// come before gnu ones because they do not depend on the system glibc.
pub(super) const HOST_TARGETS: &[&str] = if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
    &["x86_64-unknown-linux-musl", "x86_64-unknown-linux-gnu"]
} else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
    &["aarch64-unknown-linux-musl", "aarch64-unknown-linux-gnu"]
} else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
    &["aarch64-apple-darwin"]
} else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
    &["x86_64-apple-darwin"]
} else {
    &[]
};

#[derive(Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Deserialize)]
struct GithubAsset {
    name: String,
    /// `sha256:<hex>`; missing on assets uploaded before GitHub added digests.
    digest: Option<String>,
}

#[derive(Deserialize)]
struct GithubCommit {
    sha: String,
}

impl PluginManager {
    pub(super) async fn resolve_latest(
        &self,
        repository: &Repository,
    ) -> Result<ResolvedPackage, PluginInstallError> {
        let url = self.api_url(repository, &["releases", "latest"]);
        if let Some(bytes) = self.fetch_optional(url, RELEASE_RESPONSE_LIMIT).await? {
            let release: GithubRelease = serde_json::from_slice(&bytes).map_err(|error| {
                PluginInstallError::new(
                    PluginInstallErrorKind::Network,
                    format!("GitHub returned an invalid release response: {error}"),
                )
            })?;
            let commit = self
                .resolve_commit(repository, Some(&release.tag_name))
                .await?;
            let mut package = self
                .resolve_commit_ref(repository, commit, Some(&release.tag_name))
                .await?;
            let providers = package
                .manifest
                .contributes
                .providers
                .iter()
                .map(|contribution| {
                    Ok(ResolvedProvider {
                        contribution: contribution.clone(),
                        asset: release_asset(&release, contribution, self.inner.targets)?,
                    })
                })
                .collect::<Result<_, PluginInstallError>>()?;
            package.set_providers(providers);
            package.views = release_view_assets(&release, &package.manifest)?;
            return Ok(package);
        }

        let commit = self.resolve_commit(repository, None).await?;
        let package = self.resolve_commit_ref(repository, commit, None).await?;
        if !package.manifest.contributes.providers.is_empty() {
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::MissingRelease,
                "provider plugins must be installed from a release",
            ));
        }
        Ok(package)
    }

    pub(super) async fn resolve_locked(
        &self,
        repository: &Repository,
        entry: &PluginLockEntry,
    ) -> Result<ResolvedPackage, PluginInstallError> {
        let mut package = self
            .resolve_commit_ref(repository, entry.commit.clone(), entry.tag.as_deref())
            .await?;
        // Providers missing from the lock had no usable asset at install time.
        let providers = package
            .manifest
            .contributes
            .providers
            .iter()
            .map(|contribution| {
                let asset = entry
                    .providers
                    .iter()
                    .find(|locked| locked.slug == contribution.slug)
                    .cloned();
                if let Some(asset) = &asset
                    && asset.asset != contribution.asset_for(&asset.target)
                {
                    return Err(PluginInstallError::invalid_package(format!(
                        "locked asset {:?} does not match provider {:?}",
                        asset.asset, contribution.slug
                    )));
                }
                Ok(ResolvedProvider {
                    contribution: contribution.clone(),
                    asset,
                })
            })
            .collect::<Result<_, PluginInstallError>>()?;
        package.set_providers(providers);
        if let Some(view) = entry
            .views
            .iter()
            .find(|view| !view_files(&package.manifest).any(|file| file == view.file))
        {
            return Err(PluginInstallError::invalid_package(format!(
                "locked view file {:?} is not declared by the manifest",
                view.file
            )));
        }
        package.views = entry.views.clone();
        // Older installers pinned only the React files. Keep every existing
        // pin, prefer the locked commit for unpinned files, and consult the
        // original release only for a bundle absent from both.
        if let Some(tag) = entry.tag.as_deref() {
            let mut missing = HashSet::new();
            for view in &package.manifest.contributes.views {
                if let Some(file) = &view.bundle
                    && view.script.is_some()
                    && !entry.views.iter().any(|asset| asset.file == *file)
                    && self
                        .fetch_optional(
                            self.raw_url(repository, &entry.commit, file),
                            SCRIPT_FILE_LIMIT,
                        )
                        .await?
                        .is_none()
                {
                    missing.insert(file.as_str());
                }
            }
            if !missing.is_empty() {
                let url = self.api_url(repository, &["releases", "tags", tag]);
                let bytes = self
                    .fetch_bounded(url, RELEASE_RESPONSE_LIMIT, MissingResponse::Release)
                    .await?;
                let release: GithubRelease = serde_json::from_slice(&bytes)
                    .map_err(|error| PluginInstallError::invalid_package(error.to_string()))?;
                if release.tag_name != tag
                    || self.resolve_commit(repository, Some(tag)).await? != entry.commit
                {
                    return Err(PluginInstallError::invalid_package(
                        "release no longer matches the locked commit",
                    ));
                }
                let assets = release_view_assets(&release, &package.manifest)?;
                package.views.extend(
                    assets
                        .into_iter()
                        .filter(|asset| missing.contains(asset.file.as_str())),
                );
            }
        }
        Ok(package)
    }

    async fn resolve_commit(
        &self,
        repository: &Repository,
        reference: Option<&str>,
    ) -> Result<String, PluginInstallError> {
        let mut url = self.api_url(repository, &["commits"]);
        if let Some(reference) = reference {
            url.query_pairs_mut().append_pair("sha", reference);
        }
        url.query_pairs_mut().append_pair("per_page", "1");
        let bytes = self
            .fetch_bounded(url, RELEASE_RESPONSE_LIMIT, MissingResponse::Commit)
            .await?;
        let commits: Vec<GithubCommit> = serde_json::from_slice(&bytes).map_err(|error| {
            PluginInstallError::new(
                PluginInstallErrorKind::Network,
                format!("GitHub returned an invalid commit response: {error}"),
            )
        })?;
        let commit = commits.into_iter().next().ok_or_else(|| {
            PluginInstallError::new(
                PluginInstallErrorKind::MissingRelease,
                "repository reference was not found",
            )
        })?;
        validate_commit_sha(&commit.sha).map_err(PluginInstallError::invalid_package)?;
        Ok(commit.sha)
    }

    async fn resolve_commit_ref(
        &self,
        repository: &Repository,
        commit: String,
        release_tag: Option<&str>,
    ) -> Result<ResolvedPackage, PluginInstallError> {
        validate_commit_sha(&commit).map_err(PluginInstallError::invalid_package)?;
        let manifest_url = self.raw_url(repository, &commit, MANIFEST_FILE);
        let manifest_text = self
            .fetch_bounded(
                manifest_url,
                MANIFEST_LIMIT,
                MissingResponse::PackageFile(MANIFEST_FILE.into()),
            )
            .await?;
        let contents = std::str::from_utf8(&manifest_text).map_err(|error| {
            PluginInstallError::invalid_package(format!(
                "{MANIFEST_FILE} is not valid UTF-8: {error}"
            ))
        })?;
        // Inspection must be able to describe an incompatible package, so the
        // compatibility gate is calculated separately and enforced by install.
        let manifest = validate_manifest(contents, None)
            .map_err(|error| PluginInstallError::invalid_package(error.to_string()))?;
        validate_manifest_owner(&manifest, &repository.owner)
            .map_err(|error| PluginInstallError::invalid_package(error.to_string()))?;

        let minimum = Version::parse(&manifest.min_rencal_version)
            .expect("validated manifest minimum version");
        let compatible = running_app_version().is_none_or(|current| current >= minimum);
        let inspection = PluginInspection {
            id: manifest.id.clone(),
            name: manifest.name.clone(),
            description: manifest.description.clone(),
            repo: repository.display.clone(),
            version: display_version(release_tag.unwrap_or(&commit)),
            min_rencal_version: manifest.min_rencal_version.clone(),
            compatible,
            themes: manifest
                .contributes
                .themes
                .iter()
                .map(|theme| PluginThemeInspection {
                    id: theme.id.clone(),
                    name: theme.name.clone(),
                    appearance: theme.appearance.into(),
                })
                .collect(),
            fonts: manifest
                .contributes
                .fonts
                .iter()
                .map(|font| PluginFontInspection {
                    family: font.family.clone(),
                    file: font.file.clone(),
                    weight: font.weight,
                    style: font.style.into(),
                })
                .collect(),
            providers: Vec::new(),
            views: manifest
                .contributes
                .views
                .iter()
                .map(|view| PluginViewInspection {
                    id: view.id.clone(),
                    name: view.name.clone(),
                })
                .collect(),
        };
        Ok(ResolvedPackage {
            inspection,
            manifest,
            manifest_text,
            commit,
            tag: release_tag.map(str::to_owned),
            providers: Vec::new(),
            views: Vec::new(),
        })
    }
}

/// Releases are shown by tag, default-branch installs by short commit.
pub(super) fn display_version(reference: &str) -> String {
    if validate_commit_sha(reference).is_ok() {
        reference[..7].to_owned()
    } else {
        reference.to_owned()
    }
}

fn validate_commit_sha(value: &str) -> Result<(), String> {
    if value.len() == 40
        && value
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
    {
        Ok(())
    } else {
        Err(format!(
            "commit {value:?} must be a lowercase 40-character SHA"
        ))
    }
}

/// Pick the first host target the release has an asset for. A matching asset
/// without a digest is a broken release, never an unverified download.
fn release_asset(
    release: &GithubRelease,
    provider: &ProviderContribution,
    targets: &[&str],
) -> Result<Option<LockedProviderAsset>, PluginInstallError> {
    let Some((target, asset)) = targets.iter().find_map(|target| {
        let name = provider.asset_for(target);
        release
            .assets
            .iter()
            .find(|asset| asset.name == name)
            .map(|asset| (*target, asset))
    }) else {
        return Ok(None);
    };
    let sha256 = asset
        .digest
        .as_deref()
        .and_then(release_asset_sha256)
        .ok_or_else(|| {
            PluginInstallError::invalid_package(format!(
                "release {} asset {:?} has no sha256 digest",
                release.tag_name, asset.name
            ))
        })?;
    Ok(Some(LockedProviderAsset {
        slug: provider.slug.clone(),
        target: target.to_owned(),
        asset: asset.name.clone(),
        sha256,
    }))
}

/// Each view's `script`, `bundle` and `css` path, in manifest order.
pub(super) fn view_files(manifest: &PluginManifest) -> impl Iterator<Item = &str> {
    manifest.contributes.views.iter().flat_map(|view| {
        view.script
            .as_deref()
            .into_iter()
            .chain(view.bundle.as_deref())
            .chain(view.css.as_deref())
    })
}

/// Match view files to the release assets of the same file name. Files without
/// an asset come from the release commit; an asset without a digest is a
/// broken release, never an unverified download.
fn release_view_assets(
    release: &GithubRelease,
    manifest: &PluginManifest,
) -> Result<Vec<LockedViewAsset>, PluginInstallError> {
    let mut views: Vec<LockedViewAsset> = Vec::new();
    for file in view_files(manifest) {
        if views.iter().any(|view| view.file == file) {
            continue;
        }
        let name = view_asset_name(file);
        let Some(asset) = release.assets.iter().find(|asset| asset.name == name) else {
            continue;
        };
        if let Some(other) = views.iter().find(|view| view.asset() == name) {
            return Err(PluginInstallError::invalid_package(format!(
                "release asset {name:?} could be {:?} or {file:?}; give view files distinct names",
                other.file
            )));
        }
        let sha256 = asset
            .digest
            .as_deref()
            .and_then(release_asset_sha256)
            .ok_or_else(|| {
                PluginInstallError::invalid_package(format!(
                    "release {} asset {:?} has no sha256 digest",
                    release.tag_name, asset.name
                ))
            })?;
        views.push(LockedViewAsset {
            file: file.to_owned(),
            sha256,
        });
    }
    Ok(views)
}
