use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::keys::{self, KeyEdit, KeysSnapshot};
use crate::routes::error::{RpcError, RpcErrorKind};
use crate::routes::run_sync;

// get: the user's bindings from keys.toml; `keys-changed` reports later edits.
// edit: change entries (Settings → Shortcuts) and return the new bindings.

/// User key bindings stored in `~/.config/rencal/keys.toml`.
#[module]
pub struct Keys;

#[module]
impl Keys {
    /// Loads the current key bindings snapshot from `keys.toml`.
    pub async fn get() -> Result<KeysSnapshot, JsError> {
        run_sync(|_| Ok(keys::load())).await
    }

    /// Applies key binding edits to `keys.toml` and returns the updated snapshot.
    pub async fn edit(edits: Vec<KeyEdit>) -> Result<KeysSnapshot, JsError> {
        run_sync(move |_| {
            keys::edit(&edits)
                .map_err(|message| RpcError::new(RpcErrorKind::Configuration, message))
        })
        .await
    }
}
