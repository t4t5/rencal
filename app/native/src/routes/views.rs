use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::external_views::{self, ExternalViewsSnapshot};
use crate::run_sync;

// list_external: views contributed by installed plugins.

/// External calendar views contributed by installed plugins.
#[module]
pub struct Views;

#[module]
impl Views {
    /// Lists external views contributed by installed plugins.
    pub async fn list_external() -> Result<ExternalViewsSnapshot, JsError> {
        run_sync(|_| Ok(external_views::scan())).await
    }
}
