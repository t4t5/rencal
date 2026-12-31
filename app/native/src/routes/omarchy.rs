use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::platform::omarchy::{self, OmarchyColors};
use crate::routes::run_sync;

/// Omarchy desktop theme palette integration.
#[module]
pub struct Omarchy;

#[module]
impl Omarchy {
    /// Reads the active Omarchy theme palette, or `null` when Omarchy isn't present.
    pub async fn get_colors() -> Result<Option<OmarchyColors>, JsError> {
        run_sync(|_| Ok(omarchy::read_colors())).await
    }
}
