//! Desktop integration used by the native routes and the OAuth flow. Each
//! function here picks the running OS's version.

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
pub mod popover_gate;
// Built everywhere: it looks for Omarchy's theme files at runtime.
pub mod omarchy;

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

/// Whether the machine has a default route. Only asked on Linux: elsewhere the
/// UI goes by NSH's `network()`.
pub fn is_online() -> bool {
    #[cfg(target_os = "linux")]
    {
        linux::is_online()
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

/// Opens `url` in the user's browser.
pub fn open_url(url: &str) -> std::io::Result<()> {
    let (opener, args): (&str, &[&str]) = if cfg!(target_os = "macos") {
        ("open", &[])
    } else if cfg!(target_os = "windows") {
        // `cmd /c start` would cut the URL at its first `&`.
        ("rundll32", &["url.dll,FileProtocolHandler"])
    } else {
        ("xdg-open", &[])
    };
    std::process::Command::new(opener)
        .args(args)
        .arg(url)
        .spawn()
        .map(drop)
}
