use std::future::Future;
use std::sync::Arc;

use nsh_core::element::JsError;

use crate::{RUNTIME, Services, services};
use error::{RpcError, RpcErrorKind};

pub mod agents;
pub mod backend;
pub mod caldir;
pub mod commands;
pub mod config;
pub mod deep_links;
pub mod error;
pub mod keys;
pub mod omarchy;
pub mod plugins;
pub mod themes;
pub mod views;
pub mod zones;

pub type RpcResult<T> = Result<T, error::RpcError>;

/// Runs a fallible async operation on the backend's Tokio runtime and converts
/// `RpcError` into a `JsError` carrying `.kind` and `.message`.
async fn run_async<T, F>(
    work: impl FnOnce(Arc<Services>) -> F + Send + 'static,
) -> Result<T, JsError>
where
    T: Send + 'static,
    F: Future<Output = RpcResult<T>> + Send + 'static,
{
    let svc = services()?;
    RUNTIME
        .spawn(work(svc))
        .await
        .map_err(|err| RpcError::new(RpcErrorKind::Internal, err.to_string()))?
        .map_err(Into::into)
}

/// Runs a fallible blocking operation on the backend's Tokio runtime.
async fn run_sync<T>(
    work: impl FnOnce(&Services) -> RpcResult<T> + Send + 'static,
) -> Result<T, JsError>
where
    T: Send + 'static,
{
    let svc = services()?;
    RUNTIME
        .spawn_blocking(move || work(&svc))
        .await
        .map_err(|err| RpcError::new(RpcErrorKind::Internal, err.to_string()))?
        .map_err(Into::into)
}
