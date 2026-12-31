//! Download, verify and write package files into the temporary staging directory.

use std::collections::HashSet;
use std::io::Read;
use std::path::{Component, Path};

use sha2::{Digest, Sha256};

use crate::plugins::scan::{is_svg, provider_binary_path};
use crate::plugins::{
    FONT_FILE_LIMIT, ICON_FILE_LIMIT, LockedProviderAsset, LockedViewAsset, MANIFEST_FILE,
    SCRIPT_FILE_LIMIT,
};

use super::github::MissingResponse;
use super::resolve::view_files;
use super::{
    CSS_FILE_LIMIT, PACKAGE_LIMIT, PluginInstallError, PluginManager, Repository, ResolvedPackage,
};

/// Release archives are not part of `PACKAGE_LIMIT`; Tuta's are about 4 MB.
const PROVIDER_ARCHIVE_LIMIT: usize = 64 * 1024 * 1024;
const PROVIDER_BINARY_LIMIT: u64 = 256 * 1024 * 1024;

#[derive(Clone, Copy)]
enum PackageFile {
    Css,
    Script,
    Font,
    Icon,
}

impl PluginManager {
    pub(super) async fn write_staged_package(
        &self,
        directory: &Path,
        repository: &Repository,
        package: &ResolvedPackage,
    ) -> Result<(), PluginInstallError> {
        std::fs::write(directory.join(MANIFEST_FILE), &package.manifest_text).map_err(|error| {
            PluginInstallError::io(format!("could not stage {MANIFEST_FILE}"), error)
        })?;
        let mut package_size = package.manifest_text.len();
        let mut files = Vec::new();
        let mut seen = HashSet::new();
        for theme in &package.manifest.contributes.themes {
            if seen.insert(theme.css.as_str()) {
                files.push((theme.css.as_str(), PackageFile::Css));
            }
        }
        for view in &package.manifest.contributes.views {
            for script in view.script.iter().chain(&view.bundle) {
                if seen.insert(script.as_str()) {
                    files.push((script.as_str(), PackageFile::Script));
                }
            }
            if let Some(css) = &view.css
                && seen.insert(css.as_str())
            {
                files.push((css.as_str(), PackageFile::Css));
            }
        }
        for font in &package.manifest.contributes.fonts {
            if seen.insert(font.file.as_str()) {
                files.push((font.file.as_str(), PackageFile::Font));
            }
        }
        for provider in &package.manifest.contributes.providers {
            if let Some(icon) = &provider.icon
                && seen.insert(icon.as_str())
            {
                files.push((icon.as_str(), PackageFile::Icon));
            }
        }

        for (file, kind) in files {
            let limit = match kind {
                PackageFile::Css => CSS_FILE_LIMIT,
                PackageFile::Script => SCRIPT_FILE_LIMIT,
                PackageFile::Font => FONT_FILE_LIMIT,
                PackageFile::Icon => ICON_FILE_LIMIT,
            };
            let bytes = if let Some(view) = package.views.iter().find(|view| view.file == file) {
                self.fetch_view_asset(repository, package.tag.as_deref(), view, limit)
                    .await?
            } else {
                let missing = if view_files(&package.manifest).any(|view| view == file) {
                    MissingResponse::ViewFile(file.to_owned())
                } else {
                    MissingResponse::PackageFile(file.to_owned())
                };
                self.fetch_bounded(
                    self.raw_url(repository, &package.commit, file),
                    limit,
                    missing,
                )
                .await?
            };
            match kind {
                PackageFile::Font if !bytes.starts_with(b"wOF2") => {
                    return Err(PluginInstallError::invalid_package(format!(
                        "font file {file:?} does not have a valid WOFF2 signature"
                    )));
                }
                PackageFile::Icon if !is_svg(&bytes) => {
                    return Err(PluginInstallError::invalid_package(format!(
                        "provider icon {file:?} is not an SVG image"
                    )));
                }
                _ => {}
            }
            package_size += bytes.len();
            if package_size > PACKAGE_LIMIT {
                return Err(PluginInstallError::invalid_package(format!(
                    "plugin package exceeds the {} byte download limit",
                    PACKAGE_LIMIT
                )));
            }
            let path = directory.join(file);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).map_err(|error| {
                    PluginInstallError::io(format!("could not create {}", parent.display()), error)
                })?;
            }
            std::fs::write(&path, bytes).map_err(|error| {
                PluginInstallError::io(format!("could not stage {}", path.display()), error)
            })?;
        }

        for asset in package
            .providers
            .iter()
            .filter_map(|provider| provider.asset.as_ref())
        {
            let tag = package.tag.as_deref().ok_or_else(|| {
                PluginInstallError::invalid_package("provider binaries require a release")
            })?;
            self.stage_provider_binary(directory, repository, tag, asset)
                .await?;
        }
        Ok(())
    }

    async fn fetch_view_asset(
        &self,
        repository: &Repository,
        tag: Option<&str>,
        view: &LockedViewAsset,
        limit: usize,
    ) -> Result<Vec<u8>, PluginInstallError> {
        let tag = tag.ok_or_else(|| {
            PluginInstallError::invalid_package("view release assets require a release")
        })?;
        let bytes = self
            .fetch_bounded(
                self.release_asset_url(repository, tag, view.asset()),
                limit,
                MissingResponse::ReleaseAsset(view.asset().to_owned()),
            )
            .await?;
        if sha256_hex(&bytes) != view.sha256 {
            return Err(PluginInstallError::invalid_package(format!(
                "release asset {:?} does not match its sha256 digest",
                view.asset()
            )));
        }
        Ok(bytes)
    }

    /// Verify the archive against its digest before reading it, then extract
    /// only the provider binary.
    async fn stage_provider_binary(
        &self,
        directory: &Path,
        repository: &Repository,
        tag: &str,
        asset: &LockedProviderAsset,
    ) -> Result<(), PluginInstallError> {
        let archive = self
            .fetch_bounded(
                self.release_asset_url(repository, tag, &asset.asset),
                PROVIDER_ARCHIVE_LIMIT,
                MissingResponse::ReleaseAsset(asset.asset.clone()),
            )
            .await?;
        if sha256_hex(&archive) != asset.sha256 {
            return Err(PluginInstallError::invalid_package(format!(
                "release asset {:?} does not match its sha256 digest",
                asset.asset
            )));
        }
        extract_provider_binary(
            &archive,
            &asset.slug,
            &provider_binary_path(directory, &asset.slug),
        )
    }
}

pub(super) fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// Extract `caldir-provider-<slug>` from the archive root or one directory
/// below it. Other entries are never written, but any entry that could escape
/// the archive, or a binary that is a link, rejects the whole archive.
fn extract_provider_binary(
    archive: &[u8],
    slug: &str,
    destination: &Path,
) -> Result<(), PluginInstallError> {
    let binary_name = format!("caldir-provider-{slug}");
    let unreadable = |error: std::io::Error| {
        PluginInstallError::invalid_package(format!("could not read provider archive: {error}"))
    };
    let mut archive = tar::Archive::new(flate2::read::GzDecoder::new(archive));
    let mut found = false;
    for entry in archive.entries().map_err(unreadable)? {
        let mut entry = entry.map_err(unreadable)?;
        let path = entry.path().map_err(unreadable)?.into_owned();
        let mut depth = 0;
        for component in path.components() {
            match component {
                Component::Normal(_) => depth += 1,
                Component::CurDir => {}
                _ => {
                    return Err(PluginInstallError::invalid_package(format!(
                        "provider archive entry {:?} is not a relative path inside the archive",
                        path.display().to_string()
                    )));
                }
            }
        }
        if depth > 2
            || path
                .file_name()
                .is_none_or(|name| name != binary_name.as_str())
        {
            continue;
        }
        if !entry.header().entry_type().is_file() {
            return Err(PluginInstallError::invalid_package(format!(
                "{binary_name} in the provider archive is not a regular file"
            )));
        }
        if found {
            return Err(PluginInstallError::invalid_package(format!(
                "provider archive contains {binary_name} more than once"
            )));
        }
        found = true;
        write_provider_binary(&mut entry, &binary_name, destination)?;
    }
    if !found {
        return Err(PluginInstallError::invalid_package(format!(
            "provider archive does not contain {binary_name}"
        )));
    }
    Ok(())
}

fn write_provider_binary(
    source: &mut impl Read,
    binary_name: &str,
    destination: &Path,
) -> Result<(), PluginInstallError> {
    let parent = destination.parent().expect("provider binary is in bin/");
    std::fs::create_dir_all(parent).map_err(|error| {
        PluginInstallError::io(format!("could not create {}", parent.display()), error)
    })?;
    let mut file = std::fs::File::create(destination).map_err(|error| {
        PluginInstallError::io(format!("could not stage {}", destination.display()), error)
    })?;
    let written =
        std::io::copy(&mut source.take(PROVIDER_BINARY_LIMIT + 1), &mut file).map_err(|error| {
            PluginInstallError::io(format!("could not extract {binary_name}"), error)
        })?;
    if written > PROVIDER_BINARY_LIMIT {
        return Err(PluginInstallError::invalid_package(format!(
            "{binary_name} exceeds the {PROVIDER_BINARY_LIMIT} byte limit"
        )));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(std::fs::Permissions::from_mode(0o755))
            .map_err(|error| {
                PluginInstallError::io(format!("could not make {binary_name} executable"), error)
            })?;
    }
    Ok(())
}
