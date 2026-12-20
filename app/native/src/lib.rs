//! renCal's backend as the native modules TSX imports from `rencal/native`.
//! Each domain exposes a typed `#[module]`, and `Backend.onEvent` delivers
//! typed `AppEvent`s.

mod annotate;
pub mod control;
mod deep_links;
mod event_cache;
mod events;
mod external_themes;
mod external_views;
mod fs_watch;
mod host;
mod keys;
#[cfg(target_os = "linux")]
mod linux_reminders;
#[cfg(target_os = "macos")]
mod macos_notifications;
mod notifications;
mod oauth;
mod omarchy;
mod plugin_fonts;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod plugin_view;
pub mod plugins;
mod routes;
mod signal;
pub mod skill_install;
pub mod state;
mod state_bridge;
mod tasks;
mod time_zone;
#[cfg(test)]
mod typography_classes;
mod watchers;

use std::collections::BTreeMap;
use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, LazyLock, OnceLock};

use nsh_core::element::JsError;
use nsh_core::prelude::*;
use tokio::runtime::Runtime;

use events::AppEvent;
use host::AppHandle;
use routes::RpcResult;
use routes::agents::Agents;
use routes::caldir::Caldir;
use routes::commands::Commands;
use routes::config::Config;
use routes::error::{RpcError, RpcErrorKind};
use routes::keys::Keys;
use routes::omarchy::Omarchy;
use routes::platform::Platform;
use routes::plugins::Plugins;
use routes::themes::Themes;
use routes::views::Views;
use state::{AppState, ProviderDirs};
use tasks::spawn_task;

// The packager passes the same version to NSH, the CLI and the plugin manager.
const APP_VERSION: &str = match option_env!("RENCAL_VERSION") {
    Some(version) => version,
    None => env!("CARGO_PKG_VERSION"),
};

/// Shared backend state initialized once on first native call.
pub(crate) struct Services {
    pub state: Arc<AppState>,
    pub plugins: plugins::PluginManager,
}

/// The backend's own runtime: watchers and provider calls outlive any one
/// engine task.
static RUNTIME: LazyLock<Runtime> =
    LazyLock::new(|| Runtime::new().expect("failed to start the backend's runtime"));

/// Set once `load` has initialized the state; a failed load is kept to report.
static SERVICES: OnceLock<Result<Arc<Services>, String>> = OnceLock::new();

/// The crate's UI set: what TSX imports from `rencal/native`.
#[native_module("rencal/native")]
fn native(registry: &mut Registry) {
    registry.module::<Backend>();
    registry.module::<Agents>();
    registry.module::<Caldir>();
    registry.module::<Commands>();
    registry.module::<Config>();
    registry.module::<Keys>();
    registry.module::<Omarchy>();
    registry.module::<Platform>();
    registry.module::<Plugins>();
    registry.module::<Themes>();
    registry.module::<Views>();
    registry.module::<Zones>();
    // Here, on the main thread before launch, so a click that launches the
    // app reaches the handler.
    #[cfg(target_os = "macos")]
    macos_notifications::install();
}

/// The crate's native components: `rencal.plugin-view` (`plugin_view.rs`).
#[cfg(target_os = "linux")]
#[native_components(linux)]
fn components(components: &nsh_platform_linux::Components) {
    plugin_view::register(components);
}

#[cfg(target_os = "macos")]
#[native_components(macos)]
fn components(components: &nsh_platform_macos::Components) {
    plugin_view::register(components);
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

fn load() -> Result<Arc<Services>, String> {
    let provider_dirs = ProviderDirs {
        bundled: Some(bundled_providers_dir()),
        plugins: plugins::plugins_dir().ok(),
    };
    let state = AppState::load(provider_dirs)
        .map(Arc::new)
        .map_err(|err| format!("renCal cannot read caldir's config.toml:\n{err}"))?;
    let plugins = plugins::PluginManager::system()
        .map_err(|err| format!("renCal cannot initialize plugin storage:\n{err}"))?;

    let _guard = RUNTIME.enter();

    #[cfg(target_os = "macos")]
    {
        // AppKit delivers Finder opens through NSH. A direct invocation of
        // the macOS executable can also pass files and links on the command line.
        let args: Vec<String> = std::env::args().skip(1).collect();
        deep_links::enqueue_urls(&AppHandle, &state.deep_links, &launch_urls(&args));
        macos_notifications::start(state.clone());
    }

    // Development runs leave the user's installed notifier and skills alone.
    if !cfg!(debug_assertions) {
        #[cfg(target_os = "linux")]
        {
            linux_reminders::enable_notifierd_if_needed();
            linux_reminders::restart_notifierd_if_upgraded();
        }
        spawn_task("agent skills", skill_install::refresh());
    }

    #[cfg(target_os = "linux")]
    let in_process_reminders = linux_reminders::should_run_in_process_reminders();
    #[cfg(not(target_os = "linux"))]
    let in_process_reminders = true;
    if in_process_reminders && !cfg!(debug_assertions) {
        spawn_task("reminder loop", notifications::run_reminder_loop(AppHandle));
    }

    #[cfg(unix)]
    spawn_task("control socket", control::serve(AppHandle, state.clone()));
    spawn_task("state bridge", state_bridge::run(AppHandle, state.clone()));
    watchers::spawn_all(&AppHandle, &state, &plugins);

    Ok(Arc::new(Services { state, plugins }))
}

/// The `rencal:` links and `.ics` files among a launch's arguments, as URLs.
fn launch_urls(args: &[String]) -> Vec<String> {
    let cwd = std::env::current_dir().unwrap_or_default();
    let mut urls: Vec<String> = args
        .iter()
        .filter(|arg| arg.starts_with("rencal:"))
        .cloned()
        .collect();
    urls.extend(deep_links::ics_file_urls(args, &cwd));
    urls
}

pub(crate) fn services() -> Result<Arc<Services>, JsError> {
    SERVICES
        .get_or_init(load)
        .clone()
        .map_err(|message| RpcError::new(RpcErrorKind::Configuration, message).into())
}

/// Runs a fallible async operation on the backend's Tokio runtime and converts
/// `RpcError` into a `JsError` carrying `.kind` and `.message`.
pub(crate) async fn run_async<T, F>(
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
pub(crate) async fn run_sync<T>(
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

/// Time zone data (jiff): pure lookups, and all of `rencal/native` that view
/// plugins' engines keep (`plugin_view.rs`).
#[module]
pub struct Zones;

#[module]
impl Zones {
    /// The offset from UTC of the IANA zone `tz` at `epoch_ms`, in
    /// milliseconds; `null` for an unknown zone.
    pub fn zone_offset_ms(tz: String, epoch_ms: f64) -> Option<f64> {
        time_zone::offset_ms(&tz, epoch_ms)
    }

    /// The UTC instants, as epoch milliseconds, that the wallclock `local_ms`
    /// (a UTC-based count of the local fields) names in `tz`: none in a gap,
    /// two in a fold.
    pub fn zone_instants_ms(tz: String, local_ms: f64) -> Vec<f64> {
        time_zone::instants_ms(&tz, local_ms)
    }

    /// The system's IANA time zone.
    pub fn system_zone() -> String {
        iana_time_zone::get_timezone().unwrap_or_else(|_| "UTC".to_owned())
    }

    /// Every IANA zone name.
    pub fn zones() -> Vec<String> {
        time_zone::names()
    }

    /// The abbreviation of the IANA zone `tz` at `epoch_ms` ("EST"), or its
    /// offset where it has none ("+0530"); `null` for an unknown zone.
    pub fn zone_abbreviation(tz: String, epoch_ms: f64) -> Option<String> {
        time_zone::abbreviation(&tz, epoch_ms)
    }
}

/// renCal's host utilities: events, theme painting, dialogs, launch args.
#[module]
pub struct Backend;

#[module]
impl Backend {
    /// Calls `listener` with each `AppEvent` for the app's life: the promise
    /// resolves only if the backend goes away.
    pub async fn on_event(#[args(event)] listener: Callback<AppEvent>) {
        let mut events = host::subscribe();
        while let Some(event) = next_event(&mut events).await {
            listener.post(event);
        }
    }

    /// The colors of theme file `json` by token, as `#rrggbbaa`: previews paint
    /// a theme that isn't the one drawn.
    pub async fn theme_colors(
        json: String,
        dark: bool,
    ) -> Result<BTreeMap<String, String>, String> {
        let tokens = nsh_base::tokens_of(Some(&json))?;
        let colors = tokens
            .colors()
            .map(|(name, color)| {
                let color = if dark { color.dark } else { color.light };
                (
                    name.to_owned(),
                    format!("#{:08x}", nsh_core::Color::from(color).0),
                )
            })
            .collect();
        Ok(colors)
    }

    /// The path picked in the system's open dialog, a folder when `folder`,
    /// else a file with one of `extensions`; `null` when cancelled.
    pub async fn pick_path(
        folder: bool,
        title: String,
        extensions: Vec<String>,
    ) -> Result<Option<String>, String> {
        use nsh_core::file_dialog::{FileFilter, OpenDialog};
        let dialog = if folder {
            OpenDialog::folders()
        } else {
            OpenDialog::files()
        }
        .title(title);
        let dialog = if extensions.is_empty() {
            dialog
        } else {
            dialog.filter(FileFilter::new("Calendar files", extensions))
        };
        let picked = nsh_core::element::pick_paths(dialog).await?;
        let first = picked.and_then(|paths| paths.into_iter().next());
        Ok(first.map(|path| path.to_string_lossy().into_owned()))
    }

    /// Whether the machine has a default route, what `navigator.onLine` reported.
    pub async fn is_online() -> bool {
        has_default_route(
            &std::fs::read_to_string("/proc/net/route").unwrap_or_default(),
            &std::fs::read_to_string("/proc/net/ipv6_route").unwrap_or_default(),
        ) || !std::path::Path::new("/proc/net/route").exists()
    }

    /// Opens the `rencal:` links or absolute file paths handed to us by NSH.
    pub async fn open_launch_args(args: Vec<String>) -> Result<(), JsError> {
        let svc = services()?;
        let urls = launch_urls(&args);
        deep_links::enqueue_urls(&AppHandle, &svc.state.deep_links, &urls);
        Ok(())
    }

    /// Whether windows get the system's frame: off on tiling compositors, which
    /// would otherwise show GTK's header bar on a dialog.
    pub fn needs_native_decorations() -> bool {
        routes::platform::needs_native_decorations()
    }

    /// Whether annotate mode is on, from `RENCAL_ANNOTATE`, which TSX's
    /// `process.env` doesn't see in every host.
    pub fn annotate_enabled() -> bool {
        annotate::enabled()
    }

    /// Saves a screenshot of the window for annotate mode, where
    /// `RENCAL_ANNOTATE` says; resolves with its path.
    pub async fn save_screenshot() -> Result<String, String> {
        let task = RUNTIME.spawn(annotate::save_screenshot());
        task.await.map_err(|error| error.to_string())?
    }
}

/// Whether either routing table of `/proc/net` has a default route. Loopback's
/// IPv6 table always has an unreachable one.
fn has_default_route(ipv4: &str, ipv6: &str) -> bool {
    let v4 = ipv4
        .lines()
        .skip(1)
        .any(|line| line.split_whitespace().nth(1) == Some("00000000"));
    let v6 = ipv6.lines().any(|line| {
        let fields: Vec<&str> = line.split_whitespace().collect();
        fields
            .first()
            .is_some_and(|dest| dest.bytes().all(|b| b == b'0'))
            && fields.get(1) == Some(&"00")
            && fields.last() != Some(&"lo")
    });
    v4 || v6
}

/// The next event; `None` once the sender is gone. A lagged receiver skips
/// ahead, since events only mean "refetch".
async fn next_event(events: &mut tokio::sync::broadcast::Receiver<AppEvent>) -> Option<AppEvent> {
    use tokio::sync::broadcast::error::RecvError;
    loop {
        match events.recv().await {
            Ok(event) => return Some(event),
            Err(RecvError::Lagged(_)) => continue,
            Err(RecvError::Closed) => return None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::has_default_route;

    const V4_HEADER: &str = "Iface\tDestination\tGateway\n";
    const V6_LO: &str = "00000000000000000000000000000000 00 00000000000000000000000000000000 00 00000000000000000000000000000000 ffffffff 00000001 00000000 00200200 lo\n";

    #[test]
    fn a_default_route_means_online() {
        let v4 = format!("{V4_HEADER}wlan0\t00000000\t0101A8C0\n");
        assert!(has_default_route(&v4, ""));
        let v6 = V6_LO.replace(" lo", " wlan0");
        assert!(has_default_route(V4_HEADER, &v6));
    }

    #[test]
    fn local_routes_mean_offline() {
        let v4 = format!("{V4_HEADER}wlan0\t0001A8C0\t00000000\n");
        assert!(!has_default_route(&v4, V6_LO));
    }
}
