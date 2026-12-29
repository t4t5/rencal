//! Make managed packages and local checkouts match plugins.toml.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

#[cfg(unix)]
use crate::plugins::LocalLockEntry;
use crate::plugins::{PluginDeclaration, PluginLockFile, PluginsFile, save_plugin_lock_file};

use super::{
    DeclarationPolicy, PluginInstallError, PluginInstallErrorKind, PluginManager,
    PluginReconcileError, Repository, read_local_manifest, remove_path,
};

impl PluginManager {
    /// Make managed packages match the declarations file. Undeclared packages
    /// are removed only when a lock entry proves renCal installed them; loose
    /// directories and symlinked development checkouts remain untouched.
    pub async fn reconcile(&self) -> Vec<PluginReconcileError> {
        let (missing, mut errors) = {
            let _guard = self.inner.mutations.lock().await;
            let (declarations, mut locks) = match self.load_declared_state() {
                Ok((Some(declarations), locks)) => (declarations, locks),
                // Nothing is declared, so there is nothing to link or restore.
                Ok((None, locks)) => {
                    return self
                        .undeclared_warning(&locks)
                        .map(|message| PluginReconcileError {
                            package: self.inner.declarations_path.display().to_string(),
                            message,
                        })
                        .into_iter()
                        .collect();
                }
                Err(error) => {
                    return vec![PluginReconcileError {
                        package: self.inner.declarations_path.display().to_string(),
                        message: error.to_string(),
                    }];
                }
            };
            if let Err(error) = self.prune_undeclared(&declarations, &mut locks) {
                return vec![PluginReconcileError {
                    package: self.inner.declarations_path.display().to_string(),
                    message: error.to_string(),
                }];
            }
            let local_errors = self.apply_local(&declarations, &mut locks);
            let repositories = declarations
                .declarations()
                .expect("loaded declarations are valid")
                .into_iter()
                .filter_map(|declaration| match declaration {
                    PluginDeclaration::Repository(repo) => Some(repo),
                    PluginDeclaration::Local(_) => None,
                })
                .filter(|repo| {
                    locks
                        .plugins
                        .iter()
                        .find(|entry| entry.repo.eq_ignore_ascii_case(repo))
                        .is_none_or(|entry| {
                            let dir = self.inner.packages_dir.join(&entry.id);
                            !dir.is_dir() || missing_view_bundle(&dir)
                        })
                })
                .collect::<Vec<_>>();
            (repositories, local_errors)
        };

        for repo in missing {
            if let Err(error) = self.restore_entry(&repo).await {
                errors.push(PluginReconcileError {
                    package: repo,
                    message: error.to_string(),
                });
            }
        }
        errors
    }

    fn prune_undeclared(
        &self,
        declarations: &PluginsFile,
        locks: &mut PluginLockFile,
    ) -> Result<(), PluginInstallError> {
        let parsed = declarations.declarations().map_err(|error| {
            PluginInstallError::new(PluginInstallErrorKind::Configuration, error.to_string())
        })?;
        let repositories: Vec<_> = parsed
            .iter()
            .filter_map(|declaration| match declaration {
                PluginDeclaration::Repository(repo) => Some(repo.as_str()),
                PluginDeclaration::Local(_) => None,
            })
            .collect();
        let local_dirs: HashSet<_> = parsed
            .iter()
            .filter_map(|declaration| match declaration {
                PluginDeclaration::Local(path) => Some(path.clone()),
                PluginDeclaration::Repository(_) => None,
            })
            .collect();
        let removed_plugins: Vec<_> = locks
            .plugins
            .iter()
            .filter(|entry| {
                !repositories
                    .iter()
                    .any(|repo| repo.eq_ignore_ascii_case(&entry.repo))
            })
            .cloned()
            .collect();
        let removed_local: Vec<_> = locks
            .local
            .iter()
            .filter(|entry| !local_dirs.contains(Path::new(&entry.dir)))
            .cloned()
            .collect();
        if removed_plugins.is_empty() && removed_local.is_empty() {
            return Ok(());
        }

        std::fs::create_dir_all(&self.inner.packages_dir).map_err(|error| {
            PluginInstallError::io(
                format!("could not create {}", self.inner.packages_dir.display()),
                error,
            )
        })?;
        let backup = tempfile::Builder::new()
            .prefix(".rencal-prune-")
            .tempdir_in(&self.inner.packages_dir)
            .map_err(|error| PluginInstallError::io("could not create prune backup", error))?;
        let mut moved = Vec::new();
        let mut ids = HashSet::new();
        for entry in &removed_plugins {
            let has_retained_local = locks
                .local
                .iter()
                .any(|local| local.id == entry.id && local_dirs.contains(Path::new(&local.dir)));
            if !has_retained_local {
                ids.insert(entry.id.clone());
            }
        }
        ids.extend(removed_local.iter().map(|entry| entry.id.clone()));
        for id in ids {
            let target = self.inner.packages_dir.join(&id);
            match std::fs::symlink_metadata(&target) {
                Ok(metadata)
                    if removed_local.iter().any(|entry| entry.id == id)
                        && !removed_plugins.iter().any(|entry| entry.id == id)
                        && !metadata.file_type().is_symlink() => {}
                Ok(_) => {
                    let backup_package = backup.path().join(&id);
                    if let Err(error) = std::fs::rename(&target, &backup_package) {
                        restore_pruned_packages(&moved);
                        return Err(PluginInstallError::io(
                            format!("could not prune plugin {id:?}"),
                            error,
                        ));
                    }
                    moved.push((backup_package, target));
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => {
                    restore_pruned_packages(&moved);
                    return Err(PluginInstallError::io(
                        format!("could not inspect plugin {id:?}"),
                        error,
                    ));
                }
            }
        }

        let previous_locks = locks.clone();
        locks.plugins.retain(|entry| {
            repositories
                .iter()
                .any(|repo| repo.eq_ignore_ascii_case(&entry.repo))
        });
        locks
            .local
            .retain(|entry| local_dirs.contains(Path::new(&entry.dir)));
        if let Err(error) = save_plugin_lock_file(&self.inner.lock_path, locks) {
            *locks = previous_locks;
            restore_pruned_packages(&moved);
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Configuration,
                error.to_string(),
            ));
        }
        Ok(())
    }

    pub(super) fn apply_local(
        &self,
        declarations: &PluginsFile,
        locks: &mut PluginLockFile,
    ) -> Vec<PluginReconcileError> {
        let local: Vec<_> = declarations
            .declarations()
            .expect("loaded declarations are valid")
            .into_iter()
            .filter_map(|declaration| match declaration {
                PluginDeclaration::Local(path) => Some(path),
                PluginDeclaration::Repository(_) => None,
            })
            .collect();
        if local.is_empty() {
            return Vec::new();
        }

        #[cfg(not(unix))]
        return local
            .into_iter()
            .map(|path| PluginReconcileError {
                package: path.display().to_string(),
                message: "local plugins are not supported on this platform yet".into(),
            })
            .collect();

        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;

            let mut errors = Vec::new();
            if let Err(error) = std::fs::create_dir_all(&self.inner.packages_dir) {
                return vec![PluginReconcileError {
                    package: self.inner.packages_dir.display().to_string(),
                    message: format!("could not create plugin directory: {error}"),
                }];
            }
            let backup = match tempfile::Builder::new()
                .prefix(".rencal-shadow-")
                .tempdir_in(&self.inner.packages_dir)
            {
                Ok(backup) => backup,
                Err(error) => {
                    return vec![PluginReconcileError {
                        package: self.inner.packages_dir.display().to_string(),
                        message: format!("could not create local plugin backup: {error}"),
                    }];
                }
            };
            let previous_locks = locks.clone();
            let mut moved = Vec::new();
            let mut created = Vec::new();
            let mut claimed = HashSet::new();

            for dir in local {
                let label = dir.display().to_string();
                let manifest = match read_local_manifest(&dir) {
                    Ok(manifest) => manifest,
                    Err(error) => {
                        errors.push(PluginReconcileError {
                            package: label,
                            message: error.to_string(),
                        });
                        continue;
                    }
                };
                let id = manifest.id;
                if !claimed.insert(id.clone()) {
                    errors.push(PluginReconcileError {
                        package: label,
                        message: format!(
                            "plugin id {id:?} is already provided by another local checkout"
                        ),
                    });
                    continue;
                }
                let target = self.inner.packages_dir.join(&id);
                let mut moved_this = None;
                let mut needs_link = true;
                match std::fs::symlink_metadata(&target) {
                    Ok(metadata) if metadata.file_type().is_symlink() => {
                        if symlink_points_to(&target, &dir) {
                            needs_link = false;
                        } else {
                            let backup_path = backup.path().join(format!("{}-{}", moved.len(), id));
                            if let Err(error) = std::fs::rename(&target, &backup_path) {
                                errors.push(PluginReconcileError {
                                    package: label,
                                    message: format!(
                                        "could not replace local plugin link: {error}"
                                    ),
                                });
                                continue;
                            }
                            moved_this = Some((backup_path, target.clone()));
                        }
                    }
                    Ok(_) => {
                        if locks.plugins.iter().any(|entry| entry.id == id) {
                            let backup_path = backup.path().join(format!("{}-{}", moved.len(), id));
                            if let Err(error) = std::fs::rename(&target, &backup_path) {
                                errors.push(PluginReconcileError {
                                    package: label,
                                    message: format!(
                                        "could not shadow managed plugin {id:?}: {error}"
                                    ),
                                });
                                continue;
                            }
                            moved_this = Some((backup_path, target.clone()));
                        } else {
                            errors.push(PluginReconcileError {
                                package: label,
                                message: format!("{} is an unmanaged plugin directory; remove it by hand before using this local checkout", target.display()),
                            });
                            continue;
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => {
                        errors.push(PluginReconcileError {
                            package: label,
                            message: format!(
                                "could not inspect plugin slot {}: {error}",
                                target.display()
                            ),
                        });
                        continue;
                    }
                }

                if needs_link {
                    if let Err(error) = symlink(&dir, &target) {
                        if let Some((backup_path, original)) = &moved_this {
                            let _ = std::fs::rename(backup_path, original);
                        }
                        errors.push(PluginReconcileError {
                            package: label,
                            message: format!("could not link local plugin {id:?}: {error}"),
                        });
                        continue;
                    }
                    created.push(target);
                    if let Some(moved_entry) = moved_this {
                        moved.push(moved_entry);
                    }
                }

                locks.local.retain(|entry| entry.id != id);
                locks.local.push(LocalLockEntry { id, dir: label });
            }

            if *locks != previous_locks
                && let Err(error) = save_plugin_lock_file(&self.inner.lock_path, locks)
            {
                for target in created.iter().rev() {
                    let _ = remove_path(target);
                }
                restore_pruned_packages(&moved);
                *locks = previous_locks;
                errors.push(PluginReconcileError {
                    package: self.inner.lock_path.display().to_string(),
                    message: error.to_string(),
                });
            }
            errors
        }
    }

    /// Restore one declared repository. Locked commits and provider assets are
    /// fetched exactly; new declarations resolve the latest release.
    async fn restore_entry(&self, repo: &str) -> Result<(), PluginInstallError> {
        let repository = Repository::parse(repo)?;
        let _guard = self.inner.mutations.lock().await;
        let (declarations, locks) = match self.load_state() {
            Ok(state) => state,
            Err(error) => return Err(error),
        };
        if !declarations
            .plugins
            .iter()
            .any(|declared| declared.eq_ignore_ascii_case(repo))
        {
            return Ok(());
        }
        let locked = locks
            .plugins
            .iter()
            .find(|entry| entry.repo.eq_ignore_ascii_case(repo))
            .cloned();
        let package = match &locked {
            Some(entry) => self.resolve_locked(&repository, entry).await?,
            None => self.resolve_latest(&repository).await?,
        };
        if locked
            .as_ref()
            .is_some_and(|entry| package.manifest.id != entry.id)
        {
            return Err(PluginInstallError::invalid_package(format!(
                "manifest id {:?} does not match declared plugin id {:?}",
                package.manifest.id,
                locked
                    .as_ref()
                    .map(|entry| entry.id.as_str())
                    .unwrap_or_default()
            )));
        }
        self.require_compatible(&package.inspection)?;
        // Keep a locked package whose providers became unusable, as an update
        // may fix them; a new declaration must be installable like `install`.
        if locked.is_none() {
            self.require_installable(&package)?;
        }
        self.install_resolved(
            &repository,
            package,
            declarations,
            locks,
            locked.as_ref().map(|entry| entry.id.as_str()),
            DeclarationPolicy::RequireExisting,
        )
        .await?;
        Ok(())
    }
}

// Tauri installed dual releases before it knew about their NSH bundle.
// A local checkout is always its author's responsibility.
fn missing_view_bundle(dir: &Path) -> bool {
    !dir.is_symlink()
        && read_local_manifest(dir).is_ok_and(|manifest| {
            manifest
                .contributes
                .views
                .iter()
                .filter_map(|view| view.bundle.as_ref())
                .any(|file| !dir.join(file).is_file())
        })
}

#[cfg(unix)]
fn symlink_points_to(link: &Path, expected: &Path) -> bool {
    std::fs::canonicalize(link)
        .ok()
        .zip(std::fs::canonicalize(expected).ok())
        .is_some_and(|(actual, expected)| actual == expected)
}

fn restore_pruned_packages(moved: &[(PathBuf, PathBuf)]) {
    for (backup, target) in moved.iter().rev() {
        let _ = std::fs::rename(backup, target);
    }
}
