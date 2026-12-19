/// Returns true when the window should use OS-native decorations.
///
/// - macOS hides its title bar (`stores/window.ts`).
/// - Linux only decorates on known stacking WMs (GNOME, KDE, etc.); tiling
///   WMs like Hyprland/sway/i3 stay decoration-free as the app expects.
/// - Windows always decorates.
pub fn needs_native_decorations() -> bool {
    #[cfg(target_os = "windows")]
    return true;

    #[cfg(target_os = "macos")]
    return false;

    #[cfg(target_os = "linux")]
    {
        let Ok(desktop) = std::env::var("XDG_CURRENT_DESKTOP") else {
            return false;
        };
        const STACKING_WMS: &[&str] = &[
            "GNOME",
            "KDE",
            "XFCE",
            "X-CINNAMON",
            "CINNAMON",
            "MATE",
            "LXQT",
            "LXDE",
            "PANTHEON",
            "BUDGIE",
            "UNITY",
            "DEEPIN",
        ];
        let desktop_upper = desktop.to_uppercase();
        return STACKING_WMS.iter().any(|wm| desktop_upper.contains(wm));
    }

    #[allow(unreachable_code)]
    false
}

use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::deep_links::{EventDeepLink, PluginInstallLink};
use crate::run_sync;

/// OS-level deep link and opened-file queues.
#[module]
pub struct Platform;

#[module]
impl Platform {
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
