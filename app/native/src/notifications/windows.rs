//! Deliver reminders through NSH's Windows notification service.

use std::path::Path;

use reminder_core::{Notifier, ReminderNotification};

use crate::events::{AppEvent, Reminder};
use crate::host::AppHandle;

pub(super) struct WindowsNotifier;

impl Notifier for WindowsNotifier {
    fn notify(&self, notification: &ReminderNotification, _icon: Option<&Path>) {
        AppEvent::Reminder {
            payload: Reminder {
                title: notification.title.clone(),
                body: notification.body.clone(),
                event_url: notification.event_url.clone(),
            },
        }
        .emit(&AppHandle);
    }
}
