//! Reminder notifications on macOS via `UNUserNotificationCenter`.
//!
//! NSH owns the center's delegate. renCal's reminders are not NSH's own
//! notifications, so their clicks reach the foreign handler set in
//! [`install`]. Calls to the center run on the main queue, as NSH's do.
//! See `crates/reminder-core/README.md`.

use std::path::Path;
use std::sync::{Arc, Once, OnceLock};

use block2::RcBlock;
use dispatch2::DispatchQueue;
use nsh_platform_apple::notifications::{
    ForeignNotification, ForeignNotificationHandler, set_foreign_handler,
};
use objc2::MainThreadMarker;
use objc2::runtime::Bool;
use objc2_foundation::{NSBundle, NSDictionary, NSError, NSString};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationRequest,
    UNNotificationSound, UNUserNotificationCenter,
};
use parking_lot::Mutex;
use reminder_core::{Notifier, ReminderNotification};

use crate::events::AppEvent;
use crate::host::AppHandle;
use crate::state::AppState;

const EVENT_URL_KEY: &str = "event_url";

/// Where clicked event URLs go: held until `load` has the state.
enum Clicks {
    Waiting(Vec<String>),
    Ready(Arc<AppState>),
}

static CLICKS: Mutex<Clicks> = Mutex::new(Clicks::Waiting(Vec::new()));

struct ClickHandler;

impl ForeignNotificationHandler for ClickHandler {
    // NSH reports only clicks on the notification body, those that launched
    // the app included.
    fn pressed(&self, notification: &ForeignNotification) {
        let Some(event_url) = notification
            .user_info
            .get(EVENT_URL_KEY)
            .and_then(|value| value.as_str())
        else {
            log::warn!("clicked notification has no event url");
            return;
        };

        let mut clicks = CLICKS.lock();
        match &mut *clicks {
            Clicks::Waiting(urls) => urls.push(event_url.to_owned()),
            Clicks::Ready(state) => {
                let state = state.clone();
                drop(clicks);
                open(&state, vec![event_url.to_owned()]);
            }
        }
    }
}

fn open(state: &AppState, event_urls: Vec<String>) {
    crate::deep_links::enqueue_urls(&AppHandle, &state.deep_links, &event_urls);
    AppEvent::FocusWindow.emit(&AppHandle);
}

/// Registers the click handler. Runs from the native module's entry, on the
/// main thread before the app launches; elsewhere (tests, `nsh check`) it
/// does nothing.
pub fn install() {
    static INSTALLED: Once = Once::new();
    if MainThreadMarker::new().is_some() {
        INSTALLED.call_once(|| set_foreign_handler(ClickHandler));
    }
}

/// Opens the events of clicks that arrived before the state was loaded and
/// requests notification permission.
pub fn start(state: Arc<AppState>) {
    let waiting = match std::mem::replace(&mut *CLICKS.lock(), Clicks::Ready(state.clone())) {
        Clicks::Waiting(urls) => urls,
        Clicks::Ready(_) => Vec::new(),
    };
    if !waiting.is_empty() {
        open(&state, waiting);
    }

    if !is_bundled() {
        log::info!("notifications require a bundled build; reminders will only be logged");
        return;
    }
    DispatchQueue::main().exec_async(request_authorization);
}

/// `UNUserNotificationCenter` raises an Objective-C exception when the
/// binary is not inside a `.app` (e.g. `just dev`), so check the bundle
/// path rather than the bundle identifier.
fn is_bundled() -> bool {
    static BUNDLED: OnceLock<bool> = OnceLock::new();
    *BUNDLED.get_or_init(|| {
        NSBundle::mainBundle()
            .bundlePath()
            .to_string()
            .ends_with(".app")
    })
}

fn request_authorization() {
    let completion = RcBlock::new(|granted: Bool, error: *mut NSError| {
        if let Some(error) = unsafe { error.as_ref() } {
            log::warn!(
                "notification authorization failed: {}",
                error.localizedDescription()
            );
        } else if granted.as_bool() {
            log::info!("notification authorization granted");
        } else {
            log::warn!("notification authorization denied; reminders will not be shown");
        }
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
            &completion,
        );
}

pub(super) struct MacOsNotifier;

impl Notifier for MacOsNotifier {
    // A bundled app's notifications already carry the app icon.
    fn notify(&self, reminder: &ReminderNotification, _icon: Option<&Path>) {
        post(reminder);
    }
}

/// Posts `reminder` for immediate delivery. Non-blocking.
fn post(reminder: &ReminderNotification) {
    if !is_bundled() {
        log::info!(
            "reminder (not shown in unbundled build): {}",
            reminder.title
        );
        return;
    }
    let reminder = reminder.clone();
    DispatchQueue::main().exec_async(move || show(&reminder));
}

fn show(reminder: &ReminderNotification) {
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(&reminder.title));
    content.setBody(&NSString::from_str(&reminder.body));
    content.setSound(Some(&UNNotificationSound::defaultSound()));

    let event_url = NSString::from_str(&reminder.event_url);
    let user_info =
        NSDictionary::from_slices(&[&*NSString::from_str(EVENT_URL_KEY)], &[&*event_url]);
    // SAFETY: userInfo is an untyped dictionary; string keys and values are
    // property-list types, which is all UN requires.
    unsafe { content.setUserInfo(user_info.cast_unchecked()) };

    // Keyed by event, so a later reminder for the same event replaces the
    // earlier one in Notification Center instead of stacking.
    let request =
        UNNotificationRequest::requestWithIdentifier_content_trigger(&event_url, &content, None);

    let completion = RcBlock::new(|error: *mut NSError| {
        if let Some(error) = unsafe { error.as_ref() } {
            log::warn!("show err: {}", error.localizedDescription());
        }
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .addNotificationRequest_withCompletionHandler(&request, Some(&completion));
}
