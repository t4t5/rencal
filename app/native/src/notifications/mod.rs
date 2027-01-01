//! The app delivers reminders in process unless the Linux daemon is active.
//! See `crates/reminder-core/README.md` for the delivery rules.

#[cfg(target_os = "linux")]
pub mod linux;
#[cfg(target_os = "macos")]
pub mod macos;
#[cfg(target_os = "windows")]
mod windows;

use std::path::PathBuf;

use crate::tasks::spawn_task;

pub fn start_reminder_loop() {
    #[cfg(target_os = "linux")]
    if !linux::should_run_in_process_reminders() {
        return;
    }
    if !cfg!(debug_assertions) {
        spawn_task("reminder loop", run_reminder_loop());
    }
}

async fn run_reminder_loop() {
    let icon = icon_path();

    #[cfg(target_os = "linux")]
    reminder_core::run_reminder_loop(reminder_core::NotifySendNotifier, icon).await;
    #[cfg(target_os = "macos")]
    reminder_core::run_reminder_loop(macos::MacOsNotifier, icon).await;
    #[cfg(target_os = "windows")]
    reminder_core::run_reminder_loop(windows::WindowsNotifier, icon).await;
}

fn icon_path() -> Option<PathBuf> {
    #[cfg(debug_assertions)]
    return Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../packaging/icons/128x128.png"));
    #[cfg(not(debug_assertions))]
    std::env::current_exe()
        .ok()?
        .parent()
        .map(|dir| dir.join("icons/128x128.png"))
}
