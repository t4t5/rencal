use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::deep_links::{EventDeepLink, PluginInstallLink};
use crate::routes::run_sync;

/// OS-level deep link and opened-file queues.
#[module]
pub struct DeepLinks;

#[module]
impl DeepLinks {
    /// Drains pending `rencal://event` deep links.
    pub async fn take_pending_event_links() -> Result<Vec<EventDeepLink>, JsError> {
        run_sync(|svc| Ok(svc.state.deep_links.take())).await
    }

    /// Takes the pending `rencal://plugin/install` deep link, if any.
    pub async fn take_pending_plugin_install() -> Result<Option<PluginInstallLink>, JsError> {
        run_sync(|svc| Ok(svc.state.deep_links.take_plugin_install())).await
    }

    /// Takes the next pending `.ics` file path opened by the OS, if any.
    pub async fn take_pending_ics_file() -> Result<Option<String>, JsError> {
        run_sync(|svc| Ok(svc.state.deep_links.take_ics_file())).await
    }
}
