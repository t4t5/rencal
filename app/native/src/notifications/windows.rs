//! Log reminders until Windows has a native notifier.

use std::path::Path;

use reminder_core::{Notifier, ReminderNotification};

pub(super) struct LogNotifier;

impl Notifier for LogNotifier {
    fn notify(&self, notification: &ReminderNotification, _icon: Option<&Path>) {
        log::warn!(
            "reminder not shown (no Windows notifier): {}",
            notification.title
        );
    }
}
