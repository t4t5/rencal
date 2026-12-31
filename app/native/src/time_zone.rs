//! Named time zones for TSX: QuickJS's `Intl` knows only the device's zone and
//! UTC, so `app/platform/temporal.ts` asks here.

use jiff::Timestamp;
use jiff::tz::{AmbiguousOffset, TimeZone};

pub fn offset_ms(tz: &str, epoch_ms: f64) -> Option<f64> {
    if !epoch_ms.is_finite() {
        return None;
    }
    let zone = jiff::tz::db().get(tz).ok()?;
    let instant = Timestamp::from_millisecond(epoch_ms as i64).ok()?;
    Some(f64::from(zone.to_offset(instant).seconds()) * 1000.0)
}

pub fn instants_ms(tz: &str, local_ms: f64) -> Vec<f64> {
    if !local_ms.is_finite() {
        return Vec::new();
    }
    let Ok(zone) = jiff::tz::db().get(tz) else {
        return Vec::new();
    };
    let Ok(as_utc) = Timestamp::from_millisecond(local_ms as i64) else {
        return Vec::new();
    };
    let local = TimeZone::UTC.to_datetime(as_utc);
    match zone.to_ambiguous_timestamp(local).offset() {
        AmbiguousOffset::Unambiguous { offset } => offset
            .to_timestamp(local)
            .ok()
            .map(|instant| vec![instant.as_millisecond() as f64])
            .unwrap_or_default(),
        AmbiguousOffset::Fold { before, after } => [before, after]
            .into_iter()
            .filter_map(|offset| offset.to_timestamp(local).ok())
            .map(|instant| instant.as_millisecond() as f64)
            .collect(),
        AmbiguousOffset::Gap { .. } => Vec::new(),
    }
}

/// The zone's abbreviation at `epoch_ms` in the tz database ("EST", "CET"), or
/// its offset where the database has none ("+0530").
pub fn abbreviation(tz: &str, epoch_ms: f64) -> Option<String> {
    if !epoch_ms.is_finite() {
        return None;
    }
    let zone = jiff::tz::db().get(tz).ok()?;
    let instant = Timestamp::from_millisecond(epoch_ms as i64).ok()?;
    Some(zone.to_offset_info(instant).abbreviation().to_owned())
}

/// Every zone name the tz database knows.
pub fn names() -> Vec<String> {
    let mut names: Vec<String> = jiff::tz::db()
        .available()
        .map(|name| name.to_string())
        .collect();
    names.sort();
    names
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offsets_follow_daylight_saving() {
        // 2026-01-15 and 2026-07-15, 12:00 UTC.
        assert_eq!(
            offset_ms("Europe/Stockholm", 1768478400000.0),
            Some(3_600_000.0)
        );
        assert_eq!(
            offset_ms("Europe/Stockholm", 1784116800000.0),
            Some(7_200_000.0)
        );
        assert_eq!(offset_ms("Not/AZone", 0.0), None);
    }

    #[test]
    fn abbreviations_follow_daylight_saving() {
        assert_eq!(
            abbreviation("America/New_York", 1768478400000.0).as_deref(),
            Some("EST")
        );
        assert_eq!(
            abbreviation("America/New_York", 1784116800000.0).as_deref(),
            Some("EDT")
        );
        assert_eq!(abbreviation("Not/AZone", 0.0), None);
    }

    #[test]
    fn names_hold_the_common_zones() {
        let names = names();
        assert!(names.iter().any(|name| name == "Europe/Stockholm"));
        assert!(names.iter().any(|name| name == "UTC"));
    }

    #[test]
    fn a_gap_has_no_instant_and_a_fold_has_two() {
        // 2026-03-29 02:30 doesn't exist in Stockholm; 2026-10-25 02:30 happens twice.
        assert!(instants_ms("Europe/Stockholm", 1774751400000.0).is_empty());
        let fold = instants_ms("Europe/Stockholm", 1792895400000.0);
        assert_eq!(fold, vec![1792888200000.0, 1792891800000.0]);
        // 2026-01-15 12:00 local in Stockholm (+01:00) is 11:00 UTC.
        assert_eq!(
            instants_ms("Europe/Stockholm", 1768478400000.0),
            vec![1768474800000.0]
        );
    }

    #[test]
    fn every_listed_name_resolves_an_offset() {
        for name in names() {
            assert!(
                offset_ms(&name, 1768478400000.0).is_some(),
                "listed zone {name} failed offset_ms"
            );
        }
    }

    #[test]
    fn non_finite_inputs_are_rejected() {
        assert_eq!(offset_ms("UTC", f64::NAN), None);
        assert_eq!(offset_ms("UTC", f64::INFINITY), None);
        assert!(instants_ms("UTC", f64::NAN).is_empty());
        assert_eq!(abbreviation("UTC", f64::NAN), None);
    }
}
