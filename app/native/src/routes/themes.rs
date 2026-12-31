use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::plugins::themes::{self, ExternalThemeFonts, ExternalThemesSnapshot};
use crate::routes::error::{RpcError, RpcErrorKind};
use crate::routes::run_sync;

// list_external: loose CSS themes and installed plugin theme contributions.

/// Loose and plugin-contributed themes and bundled fonts.
#[module]
pub struct Themes;

#[module]
impl Themes {
    /// Lists loose CSS themes and installed plugin themes.
    pub async fn list_external() -> Result<ExternalThemesSnapshot, JsError> {
        run_sync(|_| Ok(themes::scan())).await
    }

    /// Loads bundled WOFF2 fonts declared by an installed plugin theme.
    pub async fn load_fonts(theme_id: String) -> Result<ExternalThemeFonts, JsError> {
        run_sync(move |_| {
            themes::load_fonts(&theme_id).map_err(|error| {
                let kind = match error.kind {
                    themes::ExternalThemeFontErrorKind::InvalidInput => RpcErrorKind::InvalidInput,
                    themes::ExternalThemeFontErrorKind::InvalidPackage => {
                        RpcErrorKind::InvalidPackage
                    }
                    themes::ExternalThemeFontErrorKind::Io => RpcErrorKind::Io,
                };
                RpcError::new(kind, error.to_string())
            })
        })
        .await
    }
}
