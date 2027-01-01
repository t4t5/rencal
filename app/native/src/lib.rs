//! renCal's backend as the native modules TSX imports from `rencal/native`.
//! Each domain exposes a typed `#[module]`, and `Backend.onEvent` delivers
//! typed `AppEvent`s.

pub mod control;
mod deep_links;
mod dev;
mod events;
mod host;
mod keys;
mod notifications;
mod oauth;
mod platform;
pub mod plugins;
mod routes;
pub mod skill_install;
pub mod state;
mod state_bridge;
mod tasks;
mod time_zone;
#[cfg(test)]
mod typography_classes;
mod watchers;

use std::sync::{Arc, LazyLock, OnceLock};

use nsh_core::element::JsError;
use nsh_core::prelude::*;
use tokio::runtime::Runtime;

use host::AppHandle;
use routes::agents::Agents;
pub use routes::backend::Backend;
use routes::caldir::Caldir;
use routes::commands::Commands;
use routes::config::Config;
use routes::deep_links::DeepLinks;
use routes::error::{RpcError, RpcErrorKind};
use routes::keys::Keys;
use routes::omarchy::Omarchy;
use routes::plugins::Plugins;
use routes::themes::Themes;
use routes::views::Views;
pub use routes::zones::Zones;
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
    registry.module::<DeepLinks>();
    registry.module::<Keys>();
    registry.module::<Omarchy>();
    registry.module::<Plugins>();
    registry.module::<Themes>();
    registry.module::<Views>();
    registry.module::<Zones>();
    // Here, on the main thread before launch, so a click that launches the
    // app reaches the handler.
    #[cfg(target_os = "macos")]
    notifications::macos::install();
}

/// The crate's native components: `rencal.plugin-view` (`plugins/view_host.rs`).
#[cfg(target_os = "linux")]
#[native_components(linux)]
fn components(components: &nsh_platform_linux::Components) {
    plugins::view_host::register(components);
    platform::popover_gate::install();
}

#[cfg(target_os = "macos")]
#[native_components(macos)]
fn components(components: &nsh_platform_macos::Components) {
    plugins::view_host::register(components);
}

fn load() -> Result<Arc<Services>, String> {
    let state = AppState::load(ProviderDirs::system())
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
        deep_links::enqueue_urls(
            &AppHandle,
            &state.deep_links,
            &deep_links::launch_urls(&args),
        );
        notifications::macos::start(state.clone());
    }

    // Development runs leave the user's installed notifier and skills alone.
    if !cfg!(debug_assertions) {
        #[cfg(target_os = "linux")]
        notifications::linux::prepare_daemon();
        spawn_task("agent skills", skill_install::refresh());
    }

    #[cfg(not(target_os = "windows"))]
    notifications::start_reminder_loop();

    #[cfg(unix)]
    spawn_task("control socket", control::serve(AppHandle, state.clone()));
    spawn_task("state bridge", state_bridge::run(AppHandle, state.clone()));
    watchers::spawn_all(&AppHandle, &state, &plugins);

    Ok(Arc::new(Services { state, plugins }))
}

pub(crate) fn services() -> Result<Arc<Services>, JsError> {
    SERVICES
        .get_or_init(load)
        .clone()
        .map_err(|message| RpcError::new(RpcErrorKind::Configuration, message).into())
}
