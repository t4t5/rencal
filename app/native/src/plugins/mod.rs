//! Plugin packages, installation and their contributions to the app.

mod fonts;
mod installer;
mod scan;
mod storage;
pub(crate) mod themes;
#[cfg(any(target_os = "linux", target_os = "macos"))]
pub(crate) mod view_host;
pub(crate) mod views;

use nsh_core::element::PropEnum;
use semver::Version;
use serde::{Deserialize, Serialize};

pub(crate) use installer::normalize_repository;
pub use installer::{
    InstalledPlugin, InstalledPlugins, PluginCatalog, PluginCatalogEntry, PluginFontInspection,
    PluginInspection, PluginInstallError, PluginInstallErrorKind, PluginManager,
    PluginProviderInspection, PluginReconcileError, PluginThemeInspection, PluginViewInspection,
};
pub use rencal_plugin_contract::{
    Contributions, FontContribution, MANIFEST_FILE, PluginError, PluginManifest,
    ProviderContribution, ThemeContribution, ViewContribution, is_sha256_hex, release_asset_sha256,
    validate_manifest, validate_manifest_owner, validate_package_id,
};
pub use scan::{
    PackageScan, PackageScanError, ScannedPackage, ScannedProvider, ScannedTheme, ScannedView,
    provider_dirs, provider_icon_data_url, scan_packages,
};
pub use storage::{
    LocalLockEntry, LockedProviderAsset, LockedViewAsset, PluginDeclaration, PluginLockEntry,
    PluginLockFile, PluginsFile, expand_home, load_declared_plugins, load_plugin_lock_file,
    load_plugins_file, plugins_dir, plugins_file_path, plugins_lock_path, save_plugin_lock_file,
    save_plugins_file, view_asset_name,
};

// Installation and loading enforce the same size limits, including for local checkouts.
const SCRIPT_FILE_LIMIT: usize = 2 * 1024 * 1024;
const FONT_FILE_LIMIT: usize = 1024 * 1024;
const ICON_FILE_LIMIT: usize = 64 * 1024;

/// Native bridge mirror of `rencal_plugin_contract::Appearance`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, PropEnum)]
#[serde(rename_all = "lowercase")]
pub enum Appearance {
    Dark,
    Light,
}

impl From<rencal_plugin_contract::Appearance> for Appearance {
    fn from(value: rencal_plugin_contract::Appearance) -> Self {
        match value {
            rencal_plugin_contract::Appearance::Dark => Self::Dark,
            rencal_plugin_contract::Appearance::Light => Self::Light,
        }
    }
}

/// Native bridge mirror of `rencal_plugin_contract::ContributionKind`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, PropEnum)]
#[serde(rename_all = "lowercase")]
pub enum ContributionKind {
    Theme,
    Provider,
    View,
}

/// Native bridge mirror of `rencal_plugin_contract::FontStyle`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, PropEnum)]
#[serde(rename_all = "lowercase")]
pub enum FontStyle {
    Normal,
    Italic,
    Oblique,
}

impl From<rencal_plugin_contract::FontStyle> for FontStyle {
    fn from(value: rencal_plugin_contract::FontStyle) -> Self {
        match value {
            rencal_plugin_contract::FontStyle::Normal => Self::Normal,
            rencal_plugin_contract::FontStyle::Italic => Self::Italic,
            rencal_plugin_contract::FontStyle::Oblique => Self::Oblique,
        }
    }
}

/// Local development keeps the placeholder version and skips the compatibility gate.
pub fn running_app_version() -> Option<Version> {
    let version = Version::parse(crate::APP_VERSION).expect("renCal version");
    (version != Version::new(0, 0, 1)).then_some(version)
}
