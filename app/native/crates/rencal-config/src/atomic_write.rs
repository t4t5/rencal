//! Replace a file atomically: write a temporary file beside it, then rename it
//! over the original, so readers (and watchers) never see half a file.

use std::io::{self, Write};
use std::path::Path;

/// Writes `contents` to `path`. With `follow_symlink`, a symlink at `path`
/// (a dotfiles checkout) stays in place and its target is replaced instead.
/// `new_file_mode` applies when the file doesn't exist yet; an existing file
/// keeps its permissions. `label` names the file in errors.
pub fn write_atomic(
    path: &Path,
    contents: &[u8],
    label: &str,
    follow_symlink: bool,
    new_file_mode: u32,
) -> io::Result<()> {
    #[cfg(not(unix))]
    let _ = new_file_mode;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| context(error, format!("could not create {}", parent.display())))?;
    }
    // Keep dotfile-manager symlinks intact while still replacing the actual
    // file atomically.
    let destination = match std::fs::symlink_metadata(path) {
        Ok(metadata) if follow_symlink && metadata.file_type().is_symlink() => {
            std::fs::canonicalize(path).map_err(|error| {
                context(
                    error,
                    format!("could not resolve {label} symlink {}", path.display()),
                )
            })?
        }
        _ => path.to_path_buf(),
    };
    let parent = destination.parent().ok_or_else(|| {
        io::Error::other(format!("{} has no parent directory", destination.display()))
    })?;

    #[cfg(unix)]
    let destination_mode = match std::fs::metadata(&destination) {
        Ok(metadata) => {
            use std::os::unix::fs::PermissionsExt;
            metadata.permissions().mode()
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => new_file_mode,
        Err(error) => {
            return Err(context(
                error,
                format!("could not read permissions for {}", destination.display()),
            ));
        }
    };

    let mut temporary = tempfile::NamedTempFile::new_in(parent).map_err(|error| {
        context(
            error,
            format!(
                "could not create temporary {label} beside {}",
                path.display()
            ),
        )
    })?;
    temporary
        .write_all(contents)
        .map_err(|error| context(error, format!("could not write temporary {label}")))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let permissions = std::fs::Permissions::from_mode(destination_mode);
        temporary
            .as_file()
            .set_permissions(permissions)
            .map_err(|error| {
                context(
                    error,
                    format!("could not set temporary {label} permissions"),
                )
            })?;
    }
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| context(error, format!("could not sync temporary {label}")))?;
    temporary.persist(&destination).map_err(|error| {
        context(
            error.error,
            format!("could not replace {}", destination.display()),
        )
    })?;
    Ok(())
}

/// Prefixes `error` with what was being done, keeping its kind.
fn context(error: io::Error, doing: String) -> io::Error {
    io::Error::new(error.kind(), format!("{doing}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replaces_contents_without_leaving_temporary_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("file.toml");

        write_atomic(&path, b"first", "file.toml", true, 0o644).unwrap();
        write_atomic(&path, b"second", "file.toml", true, 0o644).unwrap();

        assert_eq!(std::fs::read_to_string(&path).unwrap(), "second");
        let entries: Vec<_> = std::fs::read_dir(path.parent().unwrap())
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(entries, ["file.toml"]);
    }

    #[cfg(unix)]
    #[test]
    fn new_files_get_the_mode_and_existing_files_keep_theirs() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;

        let new = dir.path().join("new.toml");
        write_atomic(&new, b"a", "new.toml", true, 0o600).unwrap();
        assert_eq!(mode(&new), 0o600);

        let existing = dir.path().join("existing.toml");
        std::fs::write(&existing, "a").unwrap();
        std::fs::set_permissions(&existing, std::fs::Permissions::from_mode(0o640)).unwrap();
        write_atomic(&existing, b"b", "existing.toml", true, 0o600).unwrap();
        assert_eq!(mode(&existing), 0o640);
    }

    #[cfg(unix)]
    #[test]
    fn following_a_symlink_replaces_its_target_and_keeps_the_link() {
        let dir = tempfile::tempdir().unwrap();
        let dotfiles = dir.path().join("dotfiles");
        std::fs::create_dir(&dotfiles).unwrap();
        let target = dotfiles.join("config.toml");
        std::fs::write(&target, "old").unwrap();
        let link = dir.path().join("config.toml");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        write_atomic(&link, b"new", "config.toml", true, 0o644).unwrap();

        assert!(
            std::fs::symlink_metadata(&link)
                .unwrap()
                .file_type()
                .is_symlink()
        );
        assert_eq!(std::fs::read_link(&link).unwrap(), target);
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "new");
    }

    #[cfg(unix)]
    #[test]
    fn without_following_a_symlink_is_replaced_by_a_file() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("target.lock");
        std::fs::write(&target, "old").unwrap();
        let link = dir.path().join("plugins.lock");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        write_atomic(&link, b"new", "plugins.lock", false, 0o600).unwrap();

        assert!(std::fs::symlink_metadata(&link).unwrap().is_file());
        assert_eq!(std::fs::read_to_string(&link).unwrap(), "new");
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "old");
    }
}
