//! renCal-specific user preferences at ~/.config/rencal/config.toml.
//!
//! Shared by the app and the standalone reminder daemon.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

mod atomic_write;
pub use atomic_write::write_atomic;

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("Could not resolve user config directory")]
    PathResolution,
    #[error("Could not read config file {path}: {source}")]
    Read {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("Could not parse config file {path}: {source}")]
    Parse {
        path: PathBuf,
        source: toml::de::Error,
    },
    #[error("Could not serialize config: {0}")]
    Serialize(#[source] toml::ser::Error),
    #[error("Could not write config at {path}: {source}")]
    Write {
        path: PathBuf,
        source: std::io::Error,
    },
}

/// `System` shows the light or dark theme to match the OS; `Single` shows one theme.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    #[default]
    System,
    Single,
}

/// The theme mode and the themes it picks from. Switching mode keeps the others.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(default)]
pub struct ThemeConfig {
    pub mode: ThemeMode,
    pub single: String,
    pub light: String,
    pub dark: String,
}

impl Default for ThemeConfig {
    fn default() -> Self {
        Self {
            mode: ThemeMode::default(),
            single: "ren".to_string(),
            light: "ren-light".to_string(),
            dark: "ren".to_string(),
        }
    }
}

/// Before modes existed, `theme` was a single theme id.
fn deserialize_theme<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<ThemeConfig, D::Error> {
    // The table is parsed separately so its errors aren't hidden behind the untagged enum's.
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Repr {
        Legacy(String),
        Table(toml::Table),
    }
    match Repr::deserialize(deserializer)? {
        // Syncing with the system is how Omarchy's theme is followed now.
        Repr::Legacy(single) if single == "omarchy" => Ok(ThemeConfig::default()),
        Repr::Legacy(single) => Ok(ThemeConfig {
            mode: ThemeMode::Single,
            single,
            ..Default::default()
        }),
        Repr::Table(table) => toml::Value::Table(table)
            .try_into()
            .map_err(serde::de::Error::custom),
    }
}

fn default_notifications_enabled() -> bool {
    true
}

fn default_auto_sync_enabled() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum FirstDayOfWeek {
    #[default]
    Monday,
    Sunday,
}

/// How many timezones the time grid shows besides the local one.
pub const MAX_EXTRA_TIME_ZONES: usize = 2;

#[derive(Serialize, Deserialize, Clone)]
pub struct RencalConfig {
    #[serde(default = "default_notifications_enabled")]
    pub notifications_enabled: bool,

    #[serde(default = "default_auto_sync_enabled")]
    pub auto_sync_enabled: bool,

    #[serde(default)]
    pub first_day_of_week: FirstDayOfWeek,

    #[serde(default)]
    pub show_week_numbers: bool,

    /// IANA timezones shown next to the local one in the day and week views,
    /// at most `MAX_EXTRA_TIME_ZONES`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub extra_time_zones: Vec<String>,

    /// Tables must come AFTER top-level configs since they add a header:
    #[serde(default, deserialize_with = "deserialize_theme")]
    pub theme: ThemeConfig,

    #[serde(default)]
    pub groups: BTreeMap<String, Vec<String>>,
}

impl Default for RencalConfig {
    fn default() -> Self {
        Self {
            notifications_enabled: default_notifications_enabled(),
            auto_sync_enabled: default_auto_sync_enabled(),
            first_day_of_week: FirstDayOfWeek::default(),
            show_week_numbers: false,
            extra_time_zones: Vec::new(),
            theme: ThemeConfig::default(),
            groups: BTreeMap::new(),
        }
    }
}

/// The demo and headless tests use a private directory. macOS ignores XDG
/// paths and would otherwise read the user's real calendars and settings.
pub fn mock_root() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        std::env::var_os("RENCAL_MOCK_ROOT").map(PathBuf::from)
    } else {
        None
    }
}

impl RencalConfig {
    /// The app's preferences directory.
    pub fn config_dir() -> Result<PathBuf, ConfigError> {
        mock_root()
            .map(|dir| dir.join("xdg"))
            .or_else(dirs::config_dir)
            .ok_or(ConfigError::PathResolution)
            .map(|d| d.join("rencal"))
    }

    pub fn config_path() -> Result<PathBuf, ConfigError> {
        Ok(Self::config_dir()?.join("config.toml"))
    }

    /// A missing file means the user has not configured renCal yet. Existing
    /// files must be readable and valid so callers never overwrite a broken
    /// config with defaults.
    pub fn load() -> Result<Self, ConfigError> {
        Self::load_from_path(&Self::config_path()?)
    }

    fn load_from_path(path: &Path) -> Result<Self, ConfigError> {
        load_toml(path)
    }

    /// Replaces config.toml atomically, so the reminder daemon and the
    /// watcher never read half a file, and a dotfiles symlink keeps pointing
    /// at its target. Use `update` to change a loaded config.
    pub fn save(&self) -> Result<(), ConfigError> {
        self.save_to_path(&Self::config_path()?)
    }

    fn save_to_path(&self, path: &Path) -> Result<(), ConfigError> {
        let contents = toml::to_string_pretty(self).map_err(ConfigError::Serialize)?;
        write_atomic(path, contents.as_bytes(), "config.toml", true, 0o644).map_err(|source| {
            ConfigError::Write {
                path: path.to_owned(),
                source,
            }
        })
    }

    /// Loads the config, applies `change` and saves it. Updates in this
    /// process run one at a time, so concurrent changes aren't lost.
    pub fn update(change: impl FnOnce(&mut Self)) -> Result<(), ConfigError> {
        Self::update_at(&Self::config_path()?, change)
    }

    fn update_at(path: &Path, change: impl FnOnce(&mut Self)) -> Result<(), ConfigError> {
        let _guard = UPDATE_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
        let mut config = Self::load_from_path(path)?;
        change(&mut config);
        config.save_to_path(path)
    }
}

/// Serializes `RencalConfig::update`'s read-modify-write of config.toml.
static UPDATE_LOCK: Mutex<()> = Mutex::new(());

/// The part of the config the reminder loop reads. Other keys are ignored, so
/// a daemon left running across an upgrade still parses a newer app's config.
#[derive(Deserialize)]
pub struct ReminderSettings {
    #[serde(default = "default_notifications_enabled")]
    pub notifications_enabled: bool,
}

impl Default for ReminderSettings {
    fn default() -> Self {
        Self {
            notifications_enabled: default_notifications_enabled(),
        }
    }
}

impl ReminderSettings {
    pub fn load() -> Result<Self, ConfigError> {
        load_toml(&RencalConfig::config_path()?)
    }
}

fn load_toml<T: DeserializeOwned + Default>(path: &Path) -> Result<T, ConfigError> {
    let contents = match std::fs::read_to_string(path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(T::default());
        }
        Err(error) => {
            return Err(ConfigError::Read {
                path: path.to_owned(),
                source: error,
            });
        }
    };

    toml::from_str(&contents).map_err(|source| ConfigError::Parse {
        path: path.to_owned(),
        source,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_with_valid_toml_field_ordering() {
        let mut config = RencalConfig {
            auto_sync_enabled: false,
            ..Default::default()
        };

        config
            .groups
            .insert("work".to_string(), vec!["work-cal".to_string()]);

        let toml_str = toml::to_string_pretty(&config).expect("serialize");
        let reparsed: RencalConfig = toml::from_str(&toml_str).expect("re-parse");

        assert!(!reparsed.auto_sync_enabled);
        assert_eq!(
            reparsed.groups.get("work"),
            Some(&vec!["work-cal".to_string()])
        );
    }

    #[test]
    fn missing_groups_falls_back_to_empty() {
        let config: RencalConfig = toml::from_str("theme = \"ren\"").expect("parse");
        assert!(config.groups.is_empty());
    }

    #[test]
    fn first_day_of_week_defaults_to_monday_and_round_trips() {
        let config: RencalConfig = toml::from_str("theme = \"ren\"").expect("parse");
        assert_eq!(config.first_day_of_week, FirstDayOfWeek::Monday);

        let config = RencalConfig {
            first_day_of_week: FirstDayOfWeek::Sunday,
            ..Default::default()
        };
        let toml_str = toml::to_string_pretty(&config).expect("serialize");
        assert!(toml_str.contains("first_day_of_week = \"sunday\""));
        let reparsed: RencalConfig = toml::from_str(&toml_str).expect("re-parse");
        assert_eq!(reparsed.first_day_of_week, FirstDayOfWeek::Sunday);
    }

    #[test]
    fn show_week_numbers_defaults_to_false_and_round_trips() {
        let config: RencalConfig = toml::from_str("theme = \"ren\"").expect("parse");
        assert!(!config.show_week_numbers);

        let config = RencalConfig {
            show_week_numbers: true,
            ..Default::default()
        };
        let toml_str = toml::to_string_pretty(&config).expect("serialize");
        assert!(toml_str.contains("show_week_numbers = true"));
        let reparsed: RencalConfig = toml::from_str(&toml_str).expect("re-parse");
        assert!(reparsed.show_week_numbers);
    }

    #[test]
    fn extra_time_zones_default_to_none_and_round_trip_before_tables() {
        let config: RencalConfig = toml::from_str("theme = \"ren\"").expect("parse");
        assert!(config.extra_time_zones.is_empty());
        let toml_str = toml::to_string_pretty(&config).expect("serialize");
        assert!(!toml_str.contains("extra_time_zones"));

        let config = RencalConfig {
            extra_time_zones: vec!["America/Los_Angeles".into(), "Europe/London".into()],
            ..Default::default()
        };
        let toml_str = toml::to_string_pretty(&config).expect("serialize");
        assert!(toml_str.find("extra_time_zones").unwrap() < toml_str.find("[theme]").unwrap());
        let reparsed: RencalConfig = toml::from_str(&toml_str).expect("re-parse");
        assert_eq!(reparsed.extra_time_zones, config.extra_time_zones);
    }

    #[test]
    fn theme_defaults_to_ren_pair_following_the_system() {
        let config: RencalConfig = toml::from_str("").expect("parse");
        assert_eq!(config.theme, ThemeConfig::default());
        assert_eq!(config.theme.mode, ThemeMode::System);
        assert_eq!(config.theme.light, "ren-light");
        assert_eq!(config.theme.dark, "ren");
    }

    #[test]
    fn legacy_theme_string_becomes_single_theme() {
        let config: RencalConfig = toml::from_str("theme = \"nord\"").expect("parse");
        assert_eq!(
            config.theme,
            ThemeConfig {
                mode: ThemeMode::Single,
                single: "nord".into(),
                ..Default::default()
            }
        );
    }

    #[test]
    fn legacy_omarchy_theme_syncs_with_the_system() {
        let config: RencalConfig = toml::from_str("theme = \"omarchy\"").expect("parse");
        assert_eq!(config.theme, ThemeConfig::default());
    }

    #[test]
    fn theme_table_round_trips_after_scalar_keys() {
        let config = RencalConfig {
            theme: ThemeConfig {
                mode: ThemeMode::Single,
                single: "omarchy".into(),
                light: "gruvbox:light".into(),
                dark: "user:mine".into(),
            },
            ..Default::default()
        };
        let toml_str = toml::to_string_pretty(&config).expect("serialize");
        assert!(toml_str.contains("[theme]"));
        let theme_at = toml_str.find("[theme]").unwrap();
        assert!(toml_str.find("show_week_numbers").unwrap() < theme_at);
        let reparsed: RencalConfig = toml::from_str(&toml_str).expect("re-parse");
        assert_eq!(reparsed.theme, config.theme);
    }

    #[test]
    fn partial_theme_table_falls_back_to_defaults() {
        let config: RencalConfig =
            toml::from_str("[theme]\nmode = \"single\"\ndark = \"nord\"").expect("parse");
        assert_eq!(
            config.theme,
            ThemeConfig {
                mode: ThemeMode::Single,
                dark: "nord".into(),
                ..Default::default()
            }
        );
    }

    #[test]
    fn invalid_theme_table_reports_the_field_error() {
        let error = toml::from_str::<RencalConfig>("[theme]\nmode = \"dark\"")
            .err()
            .expect("unknown mode is rejected")
            .to_string();
        assert!(error.contains("unknown variant `dark`"), "{error}");
    }

    #[test]
    fn reminder_settings_parse_any_theme_shape_and_unknown_keys() {
        for contents in [
            "notifications_enabled = false\ntheme = \"nord\"",
            "notifications_enabled = false\nfuture_key = 1\n\n[theme]\nmode = \"single\"",
            "notifications_enabled = false\ntheme = 42",
        ] {
            let settings: ReminderSettings = toml::from_str(contents).expect(contents);
            assert!(!settings.notifications_enabled);
        }
        let settings: ReminderSettings = toml::from_str("").expect("parse");
        assert!(settings.notifications_enabled);
    }

    #[test]
    fn save_replaces_the_file_and_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("rencal").join("config.toml");
        let config = RencalConfig {
            show_week_numbers: true,
            ..Default::default()
        };

        config.save_to_path(&path).expect("save");

        assert!(
            RencalConfig::load_from_path(&path)
                .unwrap()
                .show_week_numbers
        );
        let entries: Vec<_> = std::fs::read_dir(path.parent().unwrap())
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(entries, ["config.toml"]);
    }

    #[cfg(unix)]
    #[test]
    fn save_keeps_a_dotfiles_symlink() {
        let dir = tempfile::tempdir().unwrap();
        let dotfiles = dir.path().join("dotfiles");
        std::fs::create_dir(&dotfiles).unwrap();
        let target = dotfiles.join("config.toml");
        std::fs::write(&target, "show_week_numbers = false\n").unwrap();
        let link = dir.path().join("config.toml");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        RencalConfig::update_at(&link, |config| config.show_week_numbers = true).expect("update");

        assert!(
            std::fs::symlink_metadata(&link)
                .unwrap()
                .file_type()
                .is_symlink()
        );
        assert_eq!(std::fs::read_link(&link).unwrap(), target);
        assert!(
            RencalConfig::load_from_path(&target)
                .unwrap()
                .show_week_numbers
        );
    }

    #[test]
    fn update_keeps_a_broken_config_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        std::fs::write(&path, "theme = [not valid TOML").unwrap();

        let error = RencalConfig::update_at(&path, |config| config.show_week_numbers = true)
            .err()
            .expect("broken config is not overwritten");

        assert!(matches!(error, ConfigError::Parse { .. }));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "theme = [not valid TOML"
        );
    }

    #[test]
    fn concurrent_updates_are_all_kept() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        let writers = 16;
        let barrier = std::sync::Barrier::new(writers);

        std::thread::scope(|scope| {
            for writer in 0..writers {
                let (path, barrier) = (&path, &barrier);
                scope.spawn(move || {
                    barrier.wait();
                    for round in 0..4 {
                        RencalConfig::update_at(path, |config| {
                            config
                                .groups
                                .insert(format!("group-{writer}-{round}"), vec![]);
                        })
                        .expect("update");
                    }
                });
            }
        });

        let config = RencalConfig::load_from_path(&path).unwrap();
        assert_eq!(config.groups.len(), writers * 4);
    }

    #[test]
    fn missing_config_file_falls_back_to_defaults() {
        let path = std::env::temp_dir().join(format!(
            "rencal-config-missing-{}-{}.toml",
            std::process::id(),
            std::thread::current().name().unwrap_or("unnamed")
        ));

        let config = RencalConfig::load_from_path(&path).expect("load missing config");

        assert_eq!(config.theme, ThemeConfig::default());
        assert!(config.groups.is_empty());
    }

    #[test]
    fn malformed_config_file_returns_an_error() {
        let path = std::env::temp_dir().join(format!(
            "rencal-config-malformed-{}-{}.toml",
            std::process::id(),
            std::thread::current().name().unwrap_or("unnamed")
        ));
        std::fs::write(&path, "theme = [not valid TOML").expect("write malformed config");

        let error = match RencalConfig::load_from_path(&path) {
            Ok(_) => panic!("malformed config was accepted"),
            Err(error) => error,
        };

        assert!(matches!(error, ConfigError::Parse { .. }));
        assert_eq!(
            std::fs::read_to_string(&path).expect("read malformed config"),
            "theme = [not valid TOML"
        );

        std::fs::remove_file(path).expect("remove malformed config");
    }
}
