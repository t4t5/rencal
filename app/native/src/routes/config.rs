use crate::routes::error::RpcError;
use std::collections::BTreeMap;

use nsh_core::element::{JsError, JsObject, PropEnum};
use nsh_core::prelude::*;
use rencal_config::{MAX_EXTRA_TIME_ZONES, RencalConfig};

use crate::run_sync;

/// Native bridge mirror of `rencal_config::FirstDayOfWeek` (the config crate stays free
/// of `nsh-core` so the notifier daemon can depend on it).
#[derive(Clone, Copy, PropEnum)]
pub enum FirstDayOfWeek {
    Monday,
    Sunday,
}

impl From<rencal_config::FirstDayOfWeek> for FirstDayOfWeek {
    fn from(value: rencal_config::FirstDayOfWeek) -> Self {
        match value {
            rencal_config::FirstDayOfWeek::Monday => Self::Monday,
            rencal_config::FirstDayOfWeek::Sunday => Self::Sunday,
        }
    }
}

impl From<FirstDayOfWeek> for rencal_config::FirstDayOfWeek {
    fn from(value: FirstDayOfWeek) -> Self {
        match value {
            FirstDayOfWeek::Monday => Self::Monday,
            FirstDayOfWeek::Sunday => Self::Sunday,
        }
    }
}

/// Native bridge mirror of `rencal_config::ThemeMode`.
#[derive(Clone, Copy, Debug, PropEnum)]
pub enum ThemeMode {
    System,
    Single,
}

impl From<rencal_config::ThemeMode> for ThemeMode {
    fn from(value: rencal_config::ThemeMode) -> Self {
        match value {
            rencal_config::ThemeMode::System => Self::System,
            rencal_config::ThemeMode::Single => Self::Single,
        }
    }
}

impl From<ThemeMode> for rencal_config::ThemeMode {
    fn from(value: ThemeMode) -> Self {
        match value {
            ThemeMode::System => Self::System,
            ThemeMode::Single => Self::Single,
        }
    }
}

/// Native bridge mirror of `rencal_config::ThemeConfig`, saved and broadcast together.
#[derive(Clone, Debug, JsObject)]
pub struct ThemeSettings {
    pub mode: ThemeMode,
    pub single: String,
    pub light: String,
    pub dark: String,
}

impl From<rencal_config::ThemeConfig> for ThemeSettings {
    fn from(value: rencal_config::ThemeConfig) -> Self {
        Self {
            mode: value.mode.into(),
            single: value.single,
            light: value.light,
            dark: value.dark,
        }
    }
}

impl From<ThemeSettings> for rencal_config::ThemeConfig {
    fn from(value: ThemeSettings) -> Self {
        Self {
            mode: value.mode.into(),
            single: value.single,
            light: value.light,
            dark: value.dark,
        }
    }
}

/// renCal preferences stored in `config.toml`.
#[module]
pub struct Config;

#[module]
impl Config {
    /// Reads the configured theme settings.
    pub async fn get_theme() -> Result<ThemeSettings, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.theme.into())).await
    }

    /// Saves the configured theme settings.
    pub async fn set_theme(settings: ThemeSettings) -> Result<(), JsError> {
        run_sync(move |_| {
            let mut config = RencalConfig::load()?;
            config.theme = settings.into();
            config.save().map_err(RpcError::from)
        })
        .await
    }

    /// Whether desktop reminder notifications are enabled.
    pub async fn get_notifications_enabled() -> Result<bool, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.notifications_enabled)).await
    }

    /// Enables or disables desktop reminder notifications.
    pub async fn set_notifications_enabled(enabled: bool) -> Result<(), JsError> {
        run_sync(move |_| {
            let mut config = RencalConfig::load()?;
            config.notifications_enabled = enabled;
            config.save().map_err(RpcError::from)
        })
        .await
    }

    /// Whether automatic background calendar sync is enabled.
    pub async fn get_auto_sync_enabled() -> Result<bool, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.auto_sync_enabled)).await
    }

    /// Enables or disables automatic background calendar sync.
    pub async fn set_auto_sync_enabled(enabled: bool) -> Result<(), JsError> {
        run_sync(move |_| {
            let mut config = RencalConfig::load()?;
            config.auto_sync_enabled = enabled;
            config.save().map_err(RpcError::from)
        })
        .await
    }

    /// First day of the week (`"monday"` or `"sunday"`).
    pub async fn get_first_day_of_week() -> Result<FirstDayOfWeek, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.first_day_of_week.into())).await
    }

    /// Sets the first day of the week.
    pub async fn set_first_day_of_week(day: FirstDayOfWeek) -> Result<(), JsError> {
        run_sync(move |_| {
            let mut config = RencalConfig::load()?;
            config.first_day_of_week = day.into();
            config.save().map_err(RpcError::from)
        })
        .await
    }

    /// Whether ISO week numbers are shown.
    pub async fn get_show_week_numbers() -> Result<bool, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.show_week_numbers)).await
    }

    /// Sets whether ISO week numbers are shown.
    pub async fn set_show_week_numbers(show: bool) -> Result<(), JsError> {
        run_sync(move |_| {
            let mut config = RencalConfig::load()?;
            config.show_week_numbers = show;
            config.save().map_err(RpcError::from)
        })
        .await
    }

    /// Additional IANA time zones shown in the week/day gutter.
    pub async fn get_extra_time_zones() -> Result<Vec<String>, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.extra_time_zones)).await
    }

    /// Saves the additional IANA time zones shown in the gutter.
    pub async fn set_extra_time_zones(mut zones: Vec<String>) -> Result<(), JsError> {
        run_sync(move |_| {
            zones.truncate(MAX_EXTRA_TIME_ZONES);
            let mut config = RencalConfig::load()?;
            config.extra_time_zones = zones;
            config.save().map_err(RpcError::from)
        })
        .await
    }

    /// Named calendar groups from `config.toml`.
    pub async fn get_groups() -> Result<BTreeMap<String, Vec<String>>, JsError> {
        run_sync(|_| Ok(RencalConfig::load()?.groups)).await
    }

    /// Saves named calendar groups to `config.toml`.
    pub async fn set_groups(groups: BTreeMap<String, Vec<String>>) -> Result<(), JsError> {
        run_sync(move |_| {
            let mut config = RencalConfig::load()?;
            config.groups = groups;
            config.save().map_err(RpcError::from)
        })
        .await
    }
}
