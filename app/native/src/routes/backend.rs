use std::collections::BTreeMap;

use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::dev::annotate;
use crate::events::AppEvent;
use crate::host::{self, AppHandle};
use crate::{RUNTIME, deep_links, platform, services};

/// renCal's host utilities: events, theme painting, dialogs, launch args.
#[module]
pub struct Backend;

#[module]
impl Backend {
    /// Calls `listener` with each `AppEvent` for the app's life: the promise
    /// resolves only if the backend goes away.
    pub async fn on_event(#[args(event)] listener: Callback<AppEvent>) {
        let mut events = host::subscribe();
        // The first Windows check can immediately deliver missed reminders.
        // Subscribe before starting it so those toasts reach the window.
        #[cfg(target_os = "windows")]
        {
            static START: std::sync::Once = std::sync::Once::new();
            START.call_once(|| {
                let _guard = RUNTIME.enter();
                crate::notifications::start_reminder_loop();
            });
        }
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
        use nsh_core::file_dialog::{FileDialog, FileFilter};
        let filter =
            (!extensions.is_empty()).then(|| FileFilter::new("Calendar files", extensions));
        let dialog = FileDialog::new().title(title).filters(filter);
        let picked = if folder {
            dialog.open_folder()
        } else {
            dialog.open_file()
        }
        .await?;
        Ok(picked.map(|path| path.to_string_lossy().into_owned()))
    }

    /// Whether the machine has a default route, what `navigator.onLine` reported.
    pub async fn is_online() -> bool {
        platform::is_online()
    }

    /// Opens the `rencal:` links or absolute file paths handed to us by NSH.
    pub async fn open_launch_args(args: Vec<String>) -> Result<(), JsError> {
        let svc = services()?;
        let urls = deep_links::launch_urls(&args);
        deep_links::enqueue_urls(&AppHandle, &svc.state.deep_links, &urls);
        Ok(())
    }

    /// Whether windows get the system's frame: off on tiling compositors, which
    /// would otherwise show GTK's header bar on a dialog.
    pub fn needs_native_decorations() -> bool {
        platform::needs_native_decorations()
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
