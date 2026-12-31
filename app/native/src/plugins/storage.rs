//! User declarations in plugins.toml and the resolved packages in plugins.lock.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use toml_edit::{Array, Document, Item, Value};

use super::{PluginError, is_sha256_hex, validate_package_id};

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct PluginsFile {
    #[serde(default)]
    pub plugins: Vec<String>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PluginDeclaration {
    Repository(String),
    Local(PathBuf),
}

impl PluginDeclaration {
    pub fn parse(value: &str) -> Result<Self, PluginError> {
        if value == "~" || value.starts_with("~/") || value.starts_with('/') {
            if value == "~/" {
                return Err(PluginError::new(
                    "local plugin path \"~/\" must name a checkout directory",
                ));
            }
            return expand_home(value).map(Self::Local);
        }
        if value.starts_with("./") || value.starts_with("../") || value.starts_with('~') {
            return Err(PluginError::new(format!(
                "local plugin path {value:?} must be absolute or start with ~/"
            )));
        }
        validate_repository(value)?;
        Ok(Self::Repository(value.to_owned()))
    }
}

impl PluginsFile {
    pub fn declarations(&self) -> Result<Vec<PluginDeclaration>, PluginError> {
        self.plugins
            .iter()
            .map(|value| PluginDeclaration::parse(value))
            .collect()
    }
}

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct PluginLockFile {
    #[serde(default)]
    pub plugins: Vec<PluginLockEntry>,
    #[serde(default)]
    pub local: Vec<LocalLockEntry>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct PluginLockEntry {
    pub id: String,
    pub repo: String,
    pub commit: String,
    /// The release the package came from; `None` for a default-branch head.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tag: Option<String>,
    /// Provider binaries installed from `tag`'s release assets.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub providers: Vec<LockedProviderAsset>,
    /// View files installed from `tag`'s release assets instead of `commit`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub views: Vec<LockedViewAsset>,
}

impl PluginLockEntry {
    /// What the package was installed from: its release tag, or the commit.
    pub fn reference(&self) -> &str {
        self.tag.as_deref().unwrap_or(&self.commit)
    }
}

/// Pins a provider binary the way `commit` pins package files.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct LockedProviderAsset {
    pub slug: String,
    pub target: String,
    pub asset: String,
    pub sha256: String,
}

/// Pins a view's `script`, `bundle` or `css` file to the release asset of the same name.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct LockedViewAsset {
    /// The manifest path the asset is installed at.
    pub file: String,
    pub sha256: String,
}

impl LockedViewAsset {
    /// The release asset's name: the file name without its directories.
    pub fn asset(&self) -> &str {
        view_asset_name(&self.file)
    }
}

/// The release asset a view file is published as.
pub fn view_asset_name(file: &str) -> &str {
    file.rsplit('/').next().unwrap_or(file)
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct LocalLockEntry {
    pub id: String,
    pub dir: String,
}

fn expand_home_with(value: &str, home: &Path) -> Result<PathBuf, PluginError> {
    if value == "~" {
        return Ok(home.to_path_buf());
    }
    if let Some(rest) = value.strip_prefix("~/") {
        if rest.is_empty() {
            return Err(PluginError::new(
                "local plugin path \"~/\" must name a checkout directory",
            ));
        }
        return Ok(home.join(rest));
    }
    let path = PathBuf::from(value);
    if path.is_absolute() {
        return Ok(path);
    }
    Err(PluginError::new(format!(
        "local plugin path {value:?} must be absolute or start with ~/"
    )))
}

pub fn expand_home(value: &str) -> Result<PathBuf, PluginError> {
    let home = dirs::home_dir()
        .ok_or_else(|| PluginError::new("could not resolve user home directory"))?;
    expand_home_with(value, &home)
}

pub fn load_plugins_file(path: &Path) -> Result<PluginsFile, PluginError> {
    Ok(load_declared_plugins(path)?.unwrap_or_default())
}

/// `None` when the file is missing or has no `plugins` key, so an absent or
/// truncated file is never mistaken for an explicit `plugins = []`.
pub fn load_declared_plugins(path: &Path) -> Result<Option<PluginsFile>, PluginError> {
    parse_plugins_file(path, &read_plugins_file(path)?)
}

fn read_plugins_file(path: &Path) -> Result<String, PluginError> {
    match std::fs::read_to_string(path) {
        Ok(contents) => Ok(contents),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            // A dotfile-manager link whose checkout moved is not an empty file.
            if let Ok(target) = std::fs::read_link(path) {
                return Err(PluginError::new(format!(
                    "{} is a broken symlink to {}",
                    path.display(),
                    target.display()
                )));
            }
            Ok(String::new())
        }
        Err(error) => Err(PluginError::new(format!(
            "could not read {}: {error}",
            path.display()
        ))),
    }
}

fn parse_plugins_file(path: &Path, contents: &str) -> Result<Option<PluginsFile>, PluginError> {
    #[derive(Deserialize)]
    struct Declared {
        plugins: Option<Vec<String>>,
    }

    let declared: Declared = toml::from_str(contents).map_err(|error| {
        PluginError::new(format!("could not parse {}: {error}", path.display()))
    })?;
    let Some(plugins) = declared.plugins else {
        return Ok(None);
    };
    let file = PluginsFile { plugins };
    validate_plugins_file(&file)?;
    Ok(Some(file))
}

pub fn save_plugins_file(path: &Path, file: &PluginsFile) -> Result<(), PluginError> {
    // Never turn a broken, hand-edited declarations file into valid defaults.
    // Callers must surface the parse error and leave the user's file untouched.
    let contents = read_plugins_file(path)?;
    parse_plugins_file(path, &contents)?;
    validate_plugins_file(file)?;
    let mut document: Document = contents.parse().map_err(|error| {
        PluginError::new(format!("could not parse {}: {error}", path.display()))
    })?;
    update_plugins_document(&mut document, file);
    write_atomic(
        path,
        document.to_string().as_bytes(),
        "plugins.toml",
        true,
        0o644,
    )
}

pub fn load_plugin_lock_file(path: &Path) -> Result<PluginLockFile, PluginError> {
    let contents = read_plugins_file(path)?;
    let file: PluginLockFile = toml::from_str(&contents).map_err(|error| {
        PluginError::new(format!("could not parse {}: {error}", path.display()))
    })?;
    validate_plugin_lock_file(&file)?;
    Ok(file)
}

pub fn save_plugin_lock_file(path: &Path, file: &PluginLockFile) -> Result<(), PluginError> {
    validate_plugin_lock_file(file)?;
    let contents = toml::to_string_pretty(file).map_err(|error| {
        PluginError::new(format!("could not serialize plugin lockfile: {error}"))
    })?;
    write_atomic(path, contents.as_bytes(), "plugins.lock", false, 0o600)
}

fn write_atomic(
    path: &Path,
    contents: &[u8],
    label: &str,
    follow_symlink: bool,
    new_file_mode: u32,
) -> Result<(), PluginError> {
    rencal_config::write_atomic(path, contents, label, follow_symlink, new_file_mode)
        .map_err(|error| PluginError::new(error.to_string()))
}

fn validate_plugin_lock_file(file: &PluginLockFile) -> Result<(), PluginError> {
    let mut ids = HashSet::new();
    let mut repositories = HashSet::new();
    for entry in &file.plugins {
        validate_package_id(&entry.id)?;
        let owner = validate_repository(&entry.repo)?;
        validate_manifest_owner_for_id(&entry.id, owner)?;
        if entry.commit.len() != 40
            || !entry
                .commit
                .bytes()
                .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
        {
            return Err(PluginError::new(format!(
                "plugin commit {:?} must be a lowercase 40-character SHA",
                entry.commit
            )));
        }
        if !entry.providers.is_empty() && entry.tag.is_none() {
            return Err(PluginError::new(format!(
                "plugin {:?} locks provider binaries without a release tag",
                entry.id
            )));
        }
        let mut slugs = HashSet::new();
        for provider in &entry.providers {
            validate_locked_provider(provider)?;
            if !slugs.insert(provider.slug.as_str()) {
                return Err(PluginError::new(format!(
                    "duplicate locked provider {:?}",
                    provider.slug
                )));
            }
        }
        if !entry.views.is_empty() && entry.tag.is_none() {
            return Err(PluginError::new(format!(
                "plugin {:?} locks view files without a release tag",
                entry.id
            )));
        }
        let mut view_files = HashSet::new();
        for view in &entry.views {
            validate_locked_view(view)?;
            if !view_files.insert(view.file.as_str()) {
                return Err(PluginError::new(format!(
                    "duplicate locked view file {:?}",
                    view.file
                )));
            }
        }
        if !ids.insert(entry.id.to_ascii_lowercase()) {
            return Err(PluginError::new(format!(
                "duplicate locked plugin id {:?}",
                entry.id
            )));
        }
        if !repositories.insert(entry.repo.to_ascii_lowercase()) {
            return Err(PluginError::new(format!(
                "duplicate locked plugin repository {:?}",
                entry.repo
            )));
        }
    }
    let mut local_ids = HashSet::new();
    for entry in &file.local {
        validate_package_id(&entry.id)?;
        if !Path::new(&entry.dir).is_absolute() {
            return Err(PluginError::new(format!(
                "local plugin directory {:?} must be absolute",
                entry.dir
            )));
        }
        if !local_ids.insert(entry.id.to_ascii_lowercase()) {
            return Err(PluginError::new(format!(
                "duplicate local plugin id {:?}",
                entry.id
            )));
        }
    }
    Ok(())
}

fn validate_locked_provider(provider: &LockedProviderAsset) -> Result<(), PluginError> {
    rencal_plugin_contract::validate_provider_slug(&provider.slug)?;
    let valid_target = !provider.target.is_empty()
        && provider.target.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_' || byte == b'-'
        });
    if !valid_target {
        return Err(PluginError::new(format!(
            "locked provider target {:?} is not a target triple",
            provider.target
        )));
    }
    if !provider.asset.ends_with(".tar.gz") || provider.asset.contains(['/', '\\']) {
        return Err(PluginError::new(format!(
            "locked provider asset {:?} must be a .tar.gz file name",
            provider.asset
        )));
    }
    if !is_sha256_hex(&provider.sha256) {
        return Err(PluginError::new(format!(
            "locked provider digest {:?} must be a lowercase sha256",
            provider.sha256
        )));
    }
    Ok(())
}

fn validate_locked_view(view: &LockedViewAsset) -> Result<(), PluginError> {
    let relative = view
        .file
        .split('/')
        .all(|part| !part.is_empty() && part != "." && part != ".." && !part.contains('\\'));
    if !relative || !(view.file.ends_with(".js") || view.file.ends_with(".css")) {
        return Err(PluginError::new(format!(
            "locked view file {:?} must be a relative .js or .css path",
            view.file
        )));
    }
    if !is_sha256_hex(&view.sha256) {
        return Err(PluginError::new(format!(
            "locked view digest {:?} must be a lowercase sha256",
            view.sha256
        )));
    }
    Ok(())
}

fn update_plugins_document(document: &mut Document, file: &PluginsFile) {
    let mut remaining: Vec<_> = file.plugins.iter().map(String::as_str).collect();

    // Keep comments and spelling on existing repository strings.
    if let Some(array) = document.get_mut("plugins").and_then(Item::as_array_mut) {
        let mut index = 0;
        while index < array.len() {
            let repo = array
                .get(index)
                .and_then(Value::as_str)
                .expect("validated plugin repository");
            if let Some(remaining_index) = remaining.iter().position(|candidate| *candidate == repo)
            {
                remaining.remove(remaining_index);
                index += 1;
            } else {
                array.remove(index);
            }
        }
        for repo in remaining {
            array.push(repo);
        }
        return;
    }

    if document.get("plugins").is_none() && file.plugins.is_empty() {
        return;
    }
    let mut array = Array::new();
    for repo in &file.plugins {
        array.push(repo.as_str());
    }
    document["plugins"] = Item::Value(Value::Array(array));
}

fn validate_plugins_file(file: &PluginsFile) -> Result<(), PluginError> {
    let mut repositories = HashSet::new();
    let mut local_paths = HashSet::new();
    for declaration in file.declarations()? {
        match declaration {
            PluginDeclaration::Repository(repo) => {
                if !repositories.insert(repo.to_ascii_lowercase()) {
                    return Err(PluginError::new(format!(
                        "duplicate plugin repository {repo:?}"
                    )));
                }
            }
            PluginDeclaration::Local(path) => {
                if !local_paths.insert(path.clone()) {
                    return Err(PluginError::new(format!(
                        "duplicate local plugin directory {:?}",
                        path.display().to_string()
                    )));
                }
            }
        }
    }
    Ok(())
}

fn validate_repository(repo: &str) -> Result<&str, PluginError> {
    let Some((owner, name)) = repo.split_once('/') else {
        return Err(PluginError::new(format!(
            "plugin repository {repo:?} must be owner/repo"
        )));
    };
    if owner.is_empty() || name.is_empty() || name.contains('/') {
        return Err(PluginError::new(format!(
            "plugin repository {repo:?} must be owner/repo"
        )));
    }
    Ok(owner)
}

pub(super) fn validate_manifest_owner_for_id(
    id: &str,
    repository_owner: &str,
) -> Result<(), PluginError> {
    let owner = id.split_once('.').expect("validated plugin id").0;
    if !owner.eq_ignore_ascii_case(repository_owner) {
        return Err(PluginError::new(format!(
            "plugin id owner {owner:?} does not match repository owner {repository_owner:?}"
        )));
    }
    Ok(())
}

pub fn plugins_file_path() -> Result<PathBuf, PluginError> {
    rencal_config::RencalConfig::config_dir()
        .map(|path| path.join("plugins.toml"))
        .map_err(|err| PluginError::new(err.to_string()))
}

fn plugin_data_dir() -> Option<PathBuf> {
    rencal_config::mock_root()
        .map(|dir| dir.join("data"))
        .or_else(dirs::data_local_dir)
}

pub fn plugins_dir() -> Result<PathBuf, PluginError> {
    plugin_data_dir()
        .map(|path| path.join("rencal/plugins"))
        .ok_or_else(|| PluginError::new("could not resolve user data directory"))
}

pub fn plugins_lock_path() -> Result<PathBuf, PluginError> {
    plugin_data_dir()
        .map(|path| path.join("rencal/plugins.lock"))
        .ok_or_else(|| PluginError::new("could not resolve user data directory"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plugins_file_round_trips_and_malformed_input_is_preserved() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("config/plugins.toml");
        let expected = PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into()],
        };
        save_plugins_file(&path, &expected).unwrap();
        assert_eq!(load_plugins_file(&path).unwrap(), expected);

        std::fs::write(&path, "plugins = [").unwrap();
        let before = std::fs::read_to_string(&path).unwrap();
        assert!(load_plugins_file(&path).is_err());
        assert!(save_plugins_file(&path, &PluginsFile::default()).is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), before);
    }

    #[cfg(unix)]
    #[test]
    fn plugins_file_is_world_readable_when_created() {
        use std::os::unix::fs::PermissionsExt;

        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("config/plugins.toml");
        save_plugins_file(&path, &PluginsFile::default()).unwrap();

        let mode = std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o644);
    }

    #[cfg(unix)]
    #[test]
    fn plugins_file_save_preserves_existing_mode() {
        use std::os::unix::fs::PermissionsExt;

        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("plugins.toml");
        std::fs::write(&path, "plugins = []\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o640)).unwrap();

        save_plugins_file(&path, &PluginsFile::default()).unwrap();

        let mode = std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o640);
    }

    const FUTURE_PLUGINS: &str = r#"# Synced between machines
schema = 2 # Written by a newer renCal
plugins = [
  'Alice/rencal-dusk', # My preferred theme
  '~/dev/rencal-dusk', # Local checkout
  'bob/rencal-dawn',
]

[sync]
machine = 'laptop' # Future top-level metadata
"#;

    #[test]
    fn plugins_file_preserves_future_fields_and_formatting_on_noop_save() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("plugins.toml");
        std::fs::write(&path, FUTURE_PLUGINS).unwrap();

        let file = load_plugins_file(&path).unwrap();
        assert_eq!(file.plugins.len(), 3);
        save_plugins_file(&path, &file).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), FUTURE_PLUGINS);
    }

    #[test]
    fn plugins_file_adds_and_removes_entries_without_losing_other_metadata() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("plugins.toml");
        std::fs::write(&path, FUTURE_PLUGINS).unwrap();

        let mut file = load_plugins_file(&path).unwrap();
        file.plugins.pop();
        file.plugins.push("carol/rencal-noon".into());
        save_plugins_file(&path, &file).unwrap();
        assert_eq!(load_plugins_file(&path).unwrap(), file);
        let contents = std::fs::read_to_string(&path).unwrap();
        assert!(contents.contains("'Alice/rencal-dusk'"));
        assert!(contents.contains("\"carol/rencal-noon\""));
        assert!(contents.contains("[sync]\nmachine = 'laptop' # Future top-level metadata\n"));
        assert!(!contents.contains("bob/rencal-dawn"));

        save_plugins_file(&path, &PluginsFile::default()).unwrap();
        assert_eq!(load_plugins_file(&path).unwrap(), PluginsFile::default());
        let contents = std::fs::read_to_string(&path).unwrap();
        assert!(contents.contains("schema = 2 # Written by a newer renCal"));
        assert!(contents.contains("[sync]\nmachine = 'laptop' # Future top-level metadata"));
    }

    #[test]
    fn plugins_file_still_rejects_invalid_known_fields_without_overwriting() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("plugins.toml");
        for contents in [
            "plugins = ['alice']\n",
            "plugins = ['alice/dusk/more']\n",
            "plugins = [42]\n",
            "plugins = ['alice/dusk', 'ALICE/DUSK']\n",
            "[[plugins]]\nrepo = 'alice/dusk'\n",
        ] {
            std::fs::write(&path, contents).unwrap();
            assert!(load_plugins_file(&path).is_err(), "{contents}");
            assert!(save_plugins_file(&path, &PluginsFile::default()).is_err());
            assert_eq!(std::fs::read_to_string(&path).unwrap(), contents);
        }
    }

    #[cfg(unix)]
    #[test]
    fn atomic_save_preserves_a_dotfiles_symlink() {
        use std::os::unix::fs::{PermissionsExt, symlink};

        let temp = tempfile::tempdir().unwrap();
        let dotfiles = temp.path().join("dotfiles/plugins.toml");
        std::fs::create_dir_all(dotfiles.parent().unwrap()).unwrap();
        std::fs::write(&dotfiles, "plugins = []\n").unwrap();
        std::fs::set_permissions(&dotfiles, std::fs::Permissions::from_mode(0o640)).unwrap();
        let path = temp.path().join("config/plugins.toml");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        symlink(&dotfiles, &path).unwrap();

        let expected = PluginsFile {
            plugins: vec!["Alice/rencal-dusk".into()],
        };
        save_plugins_file(&path, &expected).unwrap();

        assert!(
            std::fs::symlink_metadata(&path)
                .unwrap()
                .file_type()
                .is_symlink()
        );
        assert_eq!(load_plugins_file(&path).unwrap(), expected);
        assert_eq!(load_plugins_file(&dotfiles).unwrap(), expected);
        assert_eq!(
            std::fs::metadata(&dotfiles).unwrap().permissions().mode() & 0o777,
            0o640
        );
    }

    #[test]
    fn plugin_lock_file_round_trips_and_validates_resolved_metadata() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("data/plugins.lock");
        let expected = PluginLockFile {
            plugins: vec![PluginLockEntry {
                id: "alice.dusk".into(),
                repo: "Alice/rencal-dusk".into(),
                commit: "1111111111111111111111111111111111111111".into(),
                tag: Some("v1.2.3".into()),
                providers: vec![LockedProviderAsset {
                    slug: "tuta".into(),
                    target: "x86_64-unknown-linux-gnu".into(),
                    asset: "caldir-provider-tuta-x86_64-unknown-linux-gnu.tar.gz".into(),
                    sha256: "a".repeat(64),
                }],
                views: vec![LockedViewAsset {
                    file: "dist/board.js".into(),
                    sha256: "b".repeat(64),
                }],
            }],
            local: vec![LocalLockEntry {
                id: "alice.dusk".into(),
                dir: "/home/alice/dev/rencal-dusk".into(),
            }],
        };
        save_plugin_lock_file(&path, &expected).unwrap();
        assert_eq!(load_plugin_lock_file(&path).unwrap(), expected);

        let mut invalid = expected.clone();
        invalid.local[0].dir = "relative/checkout".into();
        assert!(save_plugin_lock_file(&path, &invalid).is_err());
        let mut duplicate = expected.clone();
        duplicate.local.push(expected.local[0].clone());
        assert!(save_plugin_lock_file(&path, &duplicate).is_err());

        let invalid_providers: [fn(&mut PluginLockEntry); 10] = [
            |entry| entry.tag = None,
            |entry| entry.providers[0].sha256 = "A".repeat(64),
            |entry| entry.providers[0].asset = "../caldir-provider-tuta.tar.gz".into(),
            |entry| entry.providers[0].target = "x86_64/../linux".into(),
            |entry| entry.providers.push(entry.providers[0].clone()),
            |entry| {
                entry.tag = None;
                entry.providers.clear();
            },
            |entry| entry.views[0].sha256 = "B".repeat(64),
            |entry| entry.views[0].file = "dist/../board.js".into(),
            |entry| entry.views[0].file = "dist/board.png".into(),
            |entry| entry.views.push(entry.views[0].clone()),
        ];
        for invalidate in invalid_providers {
            let mut invalid = expected.clone();
            invalidate(&mut invalid.plugins[0]);
            assert!(
                save_plugin_lock_file(&path, &invalid).is_err(),
                "{invalid:?}"
            );
        }
    }

    #[test]
    fn plugin_lock_file_reads_entries_written_before_provider_support() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("plugins.lock");
        let contents = r#"[[plugins]]
id = "alice.dusk"
repo = "Alice/rencal-dusk"
commit = "1111111111111111111111111111111111111111"
"#;
        std::fs::write(&path, contents).unwrap();

        let locks = load_plugin_lock_file(&path).unwrap();
        assert_eq!(locks.plugins[0].tag, None);
        assert!(locks.plugins[0].providers.is_empty());
        save_plugin_lock_file(&path, &locks).unwrap();
        let saved = std::fs::read_to_string(&path).unwrap();
        assert!(
            !saved.contains("tag") && !saved.contains("providers"),
            "{saved}"
        );
    }

    #[test]
    fn parses_local_and_repository_declarations() {
        assert!(matches!(
            PluginDeclaration::parse("/opt/rencal-dusk").unwrap(),
            PluginDeclaration::Local(_)
        ));
        assert!(matches!(
            PluginDeclaration::parse("alice/dusk").unwrap(),
            PluginDeclaration::Repository(_)
        ));
        for value in ["./dusk", "../dusk", "~alice/dusk", "~/"] {
            assert!(PluginDeclaration::parse(value).is_err(), "{value}");
        }
    }

    #[test]
    fn local_declarations_dedupe_by_expanded_path() {
        let home = Path::new("/home/alice");
        assert_eq!(
            expand_home_with("~/dev/dusk", home).unwrap(),
            Path::new("/home/alice/dev/dusk")
        );
        let file = PluginsFile {
            plugins: vec!["~/dev/dusk".into(), "/home/alice/dev/dusk".into()],
        };
        let expanded: Vec<_> = file
            .plugins
            .iter()
            .map(|value| expand_home_with(value, home).unwrap())
            .collect();
        assert_eq!(expanded[0], expanded[1]);
    }
}
