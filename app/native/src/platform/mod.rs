//! Desktop integration used by the native routes and the OAuth flow.

mod linux;

// These integrations detect their tools, theme files and /proc at runtime.
pub use linux::{annotate, is_online, omarchy};

/// Returns true when the window should use OS-native decorations.
///
/// - macOS hides its title bar (`shell/window.ts`).
/// - Linux only decorates on known stacking WMs (GNOME, KDE, etc.); tiling
///   WMs like Hyprland/sway/i3 stay decoration-free as the app expects.
/// - Windows always decorates.
pub fn needs_native_decorations() -> bool {
    #[cfg(target_os = "linux")]
    {
        linux::needs_native_decorations()
    }
    #[cfg(not(target_os = "linux"))]
    {
        cfg!(target_os = "windows")
    }
}

/// Opens `url` in the user's browser.
pub fn open_url(url: &str) -> std::io::Result<()> {
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(opener)
        .arg(url)
        .spawn()
        .map(drop)
}
