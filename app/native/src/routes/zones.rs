use nsh_core::prelude::*;

use crate::time_zone;

/// Time zone data (jiff): pure lookups, and all of `rencal/native` that view
/// plugins' engines keep (`plugins/view_host.rs`).
#[module]
pub struct Zones;

#[module]
impl Zones {
    /// The offset from UTC of the IANA zone `tz` at `epoch_ms`, in
    /// milliseconds; `null` for an unknown zone.
    pub fn zone_offset_ms(tz: String, epoch_ms: f64) -> Option<f64> {
        time_zone::offset_ms(&tz, epoch_ms)
    }

    /// The UTC instants, as epoch milliseconds, that the wallclock `local_ms`
    /// (a UTC-based count of the local fields) names in `tz`: none in a gap,
    /// two in a fold.
    pub fn zone_instants_ms(tz: String, local_ms: f64) -> Vec<f64> {
        time_zone::instants_ms(&tz, local_ms)
    }

    /// The system's IANA time zone.
    pub fn system_zone() -> String {
        iana_time_zone::get_timezone().unwrap_or_else(|_| "UTC".to_owned())
    }

    /// Every IANA zone name.
    pub fn zones() -> Vec<String> {
        time_zone::names()
    }

    /// The abbreviation of the IANA zone `tz` at `epoch_ms` ("EST"), or its
    /// offset where it has none ("+0530"); `null` for an unknown zone.
    pub fn zone_abbreviation(tz: String, epoch_ms: f64) -> Option<String> {
        time_zone::abbreviation(&tz, epoch_ms)
    }
}
