//! The event channel between the backend and `Backend.onEvent`.

use std::sync::LazyLock;

use tokio::sync::broadcast;

use crate::events::AppEvent;

/// Events waiting for TSX. Bursts are coalesced by the watchers, so a lagging
/// listener only ever misses repeats of a "go refetch".
static EVENTS: LazyLock<broadcast::Sender<AppEvent>> = LazyLock::new(|| broadcast::channel(256).0);

#[derive(Clone, Copy)]
pub struct AppHandle;

impl AppHandle {
    pub fn emit(&self, event: AppEvent) {
        // No receiver just means no window has subscribed yet.
        let _ = EVENTS.send(event);
    }
}

pub fn subscribe() -> broadcast::Receiver<AppEvent> {
    EVENTS.subscribe()
}
