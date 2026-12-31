use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::control::{CommandOutcome, CommandRequest};
use crate::routes::run_sync;

// `rencal do` requests. take_pending: drain the queue (`command-requested`
// signals new ones); respond: report a request's outcome.

/// Control-socket command requests from `rencal do`.
#[module]
pub struct Commands;

#[module]
impl Commands {
    /// Drains queued `rencal do` command requests.
    pub async fn take_pending() -> Result<Vec<CommandRequest>, JsError> {
        run_sync(|svc| Ok(svc.state.commands.take())).await
    }

    /// Reports the outcome of a `rencal do` request back to the caller.
    pub async fn respond(id: u32, outcome: CommandOutcome) -> Result<(), JsError> {
        run_sync(move |svc| {
            svc.state.commands.resolve(id, outcome);
            Ok(())
        })
        .await
    }
}
