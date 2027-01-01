//! The notification contract shared with the frontend. State changes flow
//! through AppState's watch channels and state_bridge; other producers keep
//! ownership of their notifications. `Backend.onEvent` delivers `AppEvent`
//! directly to TSX as a typed discriminated union.

use nsh_core::element::JsObject;

use crate::keys::KeysSnapshot;
use crate::platform::omarchy::OmarchyColors;
use crate::plugins::themes::ExternalThemesSnapshot;
use crate::plugins::views::ExternalViewsSnapshot;
use crate::routes::caldir::CaldirSettings;
use crate::routes::config::ThemeSettings;

#[derive(Clone, JsObject)]
pub struct Reminder {
    pub title: String,
    pub body: String,
    pub event_url: String,
}

#[derive(Clone, JsObject)]
#[prop(tag = "name")]
pub enum AppEvent {
    #[prop(rename = "caldir-config-changed")]
    CaldirConfigChanged { payload: CaldirSettings },
    #[prop(rename = "calendars-changed")]
    CalendarsChanged,
    #[prop(rename = "events-changed")]
    EventsChanged,
    #[prop(rename = "providers-changed")]
    ProvidersChanged,
    #[prop(rename = "event-deep-link-available")]
    EventDeepLinkAvailable,
    #[prop(rename = "plugin-deep-link-available")]
    PluginDeepLinkAvailable,
    #[prop(rename = "ics-file-available")]
    IcsFileAvailable,
    #[prop(rename = "rencal-config-changed")]
    RencalConfigChanged,
    #[prop(rename = "system-tz-changed")]
    SystemTzChanged { payload: String },
    #[prop(rename = "omarchy-theme-changed")]
    OmarchyThemeChanged { payload: OmarchyColors },
    #[prop(rename = "external-themes-changed")]
    ExternalThemesChanged { payload: ExternalThemesSnapshot },
    #[prop(rename = "external-views-changed")]
    ExternalViewsChanged { payload: ExternalViewsSnapshot },
    #[prop(rename = "keys-changed")]
    KeysChanged { payload: KeysSnapshot },
    /// `rencal do` queued a command; drain it with `Commands.takePending`.
    #[cfg_attr(not(unix), allow(dead_code))]
    #[prop(rename = "command-requested")]
    CommandRequested,
    /// Emitted by the frontend only; still part of the contract.
    #[allow(dead_code)]
    #[prop(rename = "theme-changed")]
    ThemeChanged { payload: ThemeSettings },
    /// A notification click asked for the main window.
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    #[prop(rename = "focus-window")]
    FocusWindow,
    /// Windows hands delivery to NSH on the UI thread.
    #[cfg_attr(not(target_os = "windows"), allow(dead_code))]
    #[prop(rename = "reminder")]
    Reminder { payload: Reminder },
}

impl AppEvent {
    pub fn emit(self, app: &crate::host::AppHandle) {
        app.emit(self);
    }
}
