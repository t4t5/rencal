use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::plugins::{
    InstalledPlugins, PluginCatalog, PluginInspection, PluginInstallError, PluginInstallErrorKind,
};
use crate::routes::error::{RpcError, RpcErrorKind};
use crate::routes::run_async;

/// Plugin catalog, listing, installation, and removal.
#[module]
pub struct Plugins;

#[module]
impl Plugins {
    /// Lists installed plugins and any reconciliation errors.
    pub async fn list() -> Result<InstalledPlugins, JsError> {
        run_async(|svc| async move { Ok(svc.plugins.list().await) }).await
    }

    /// Fetches the renCal plugin catalog.
    pub async fn catalog() -> Result<PluginCatalog, JsError> {
        run_async(|svc| async move { Ok(svc.plugins.catalog().await) }).await
    }

    /// Installs or updates a plugin from a GitHub repository.
    pub async fn install(repo: String) -> Result<PluginInspection, JsError> {
        run_async(move |svc| async move {
            svc.plugins
                .install(&repo)
                .await
                .map_err(|error| RpcError::from(error).context(format!("Plugin [{repo}]")))
        })
        .await
    }

    /// Uninstalls a plugin by id.
    pub async fn uninstall(id: String) -> Result<(), JsError> {
        run_async(move |svc| async move {
            svc.plugins
                .uninstall(&id)
                .await
                .map_err(|error| RpcError::from(error).context(format!("Plugin [{id}]")))
        })
        .await
    }
}

impl From<PluginInstallError> for RpcError {
    fn from(error: PluginInstallError) -> Self {
        let kind = match error.kind {
            PluginInstallErrorKind::InvalidInput => RpcErrorKind::InvalidInput,
            PluginInstallErrorKind::Network => RpcErrorKind::Network,
            PluginInstallErrorKind::RateLimited => RpcErrorKind::RateLimited,
            PluginInstallErrorKind::MissingRelease => RpcErrorKind::MissingRelease,
            PluginInstallErrorKind::Incompatible => RpcErrorKind::Incompatible,
            PluginInstallErrorKind::InvalidPackage => RpcErrorKind::InvalidPackage,
            PluginInstallErrorKind::Configuration => RpcErrorKind::Configuration,
            PluginInstallErrorKind::Io => RpcErrorKind::Io,
        };
        Self::new(kind, error.to_string())
    }
}
