pub mod server;

use tokio::sync::watch;

/// The browser sign-in renCal waits on. Starting another, or cancelling,
/// ends the wait: a sign-in that failed in the browser never calls back.
pub struct BrowserSignIns {
    generation: watch::Sender<u64>,
}

impl Default for BrowserSignIns {
    fn default() -> Self {
        Self {
            generation: watch::channel(0).0,
        }
    }
}

impl BrowserSignIns {
    /// Ends any sign-in in progress; the token returned ends at the next `begin` or `cancel`.
    pub fn begin(&self) -> watch::Receiver<u64> {
        self.cancel();
        self.generation.subscribe()
    }

    pub fn cancel(&self) {
        self.generation.send_modify(|generation| *generation += 1);
    }
}

/// Resolves once `token`'s sign-in has been superseded or cancelled.
pub async fn ended(token: &mut watch::Receiver<u64>) {
    // The sender lives in `AppState`; if it's gone, so is the app.
    let _ = token.changed().await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;
    use tokio::time::timeout;

    async fn has_ended(token: &mut watch::Receiver<u64>) -> bool {
        timeout(Duration::from_millis(50), ended(token))
            .await
            .is_ok()
    }

    #[tokio::test]
    async fn a_newer_sign_in_or_a_cancel_ends_the_wait() {
        let sign_ins = BrowserSignIns::default();
        let mut first = sign_ins.begin();
        assert!(!has_ended(&mut first).await);

        let mut second = sign_ins.begin();
        assert!(has_ended(&mut first).await);
        assert!(!has_ended(&mut second).await);

        sign_ins.cancel();
        assert!(has_ended(&mut second).await);
    }
}
