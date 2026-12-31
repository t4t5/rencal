use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::routes::error::{RpcError, RpcErrorKind};
use crate::routes::{run_async, run_sync};
use crate::skill_install::{self, Skill, SkillsStatus};

/// Agent skill installation and status.
#[module]
pub struct Agents;

#[module]
impl Agents {
    /// Status of renCal's agent skills across detected coding agents.
    pub async fn skills() -> Result<SkillsStatus, JsError> {
        run_sync(|_| skill_install::status().map_err(skill_error)).await
    }

    /// Downloads and links `skill` into detected coding agents.
    pub async fn install_skill(skill: Skill) -> Result<SkillsStatus, JsError> {
        run_async(move |_| async move {
            let files = skill_install::files(skill)
                .await
                .map_err(|error| RpcError::new(RpcErrorKind::Network, error))?;
            skill_install::install(skill, &files).map_err(skill_error)?;
            skill_install::status().map_err(skill_error)
        })
        .await
    }

    /// Removes `skill` links from detected coding agents.
    pub async fn uninstall_skill(skill: Skill) -> Result<SkillsStatus, JsError> {
        run_sync(move |_| {
            skill_install::uninstall(skill).map_err(skill_error)?;
            skill_install::status().map_err(skill_error)
        })
        .await
    }
}

fn skill_error(message: String) -> RpcError {
    RpcError::new(RpcErrorKind::Io, message)
}
