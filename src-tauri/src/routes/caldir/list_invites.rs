use super::helpers::{event_time_sort_key, is_visible, rsvp_email};
use super::types::CalendarEvent;
use crate::routes::TauResult;
use crate::state::AppState;

pub(super) fn handler(
    state: &AppState,
    calendar_slugs: Vec<String>,
) -> TauResult<Vec<CalendarEvent>> {
    let mut invites = Vec::new();

    for slug in &calendar_slugs {
        let calendar = state.caldir().calendar(slug)?;
        let Some(email) = rsvp_email(&calendar) else {
            continue;
        };

        let parsed = state.events(slug)?;
        for event in parsed.iter() {
            if !is_visible(event) {
                continue;
            }
            if event.is_pending_invite_for(email) {
                invites.push(CalendarEvent::from_event(event, slug, None));
            }
        }
    }

    invites.sort_by_key(|a| event_time_sort_key(&a.start));
    Ok(invites)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::routes::caldir::{Calendar, ResponseStatus, rsvp};
    use crate::routes::error::RpcErrorKind;
    use crate::state::ProviderDirs;

    // Both accounts were invited to the same event. The first account also
    // syncs a colleague's calendar with write access.
    fn fixture() -> (tempfile::TempDir, AppState) {
        let dir = tempfile::tempdir().unwrap();
        let config = dir.path().join("config.toml");
        std::fs::write(
            &config,
            format!("calendar_dir = {:?}", dir.path().join("data")),
        )
        .unwrap();
        let state = AppState::load_from(config, ProviderDirs::default()).unwrap();
        for (slug, account, id, read_only) in [
            ("shared", "me@example.com", "colleague@example.com", false),
            ("mine", "me@example.com", "Me@example.com", false),
            ("work", "work@example.com", "primary", false),
            ("readonly", "me@example.com", "me@example.com", true),
        ] {
            let config = toml::from_str(&format!(
                "read_only = {read_only}\n[remote]\nprovider = 'google'\n\
                 google_account = '{account}'\ngoogle_calendar_id = '{id}'"
            ))
            .unwrap();
            let calendar = state.caldir().create_calendar(slug, Some(config)).unwrap();
            std::fs::write(
                calendar.path().join("meeting.ics"),
                "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:meeting\r\n\
                 DTSTAMP:20260101T000000Z\r\nDTSTART:20260105T090000Z\r\nDTEND:20260105T100000Z\r\n\
                 ORGANIZER:mailto:host@example.com\r\n\
                 ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:me@example.com\r\n\
                 ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:work@example.com\r\n\
                 END:VEVENT\r\nEND:VCALENDAR\r\n",
            )
            .unwrap();
        }
        (dir, state)
    }

    #[test]
    fn lists_only_the_account_copy_and_keeps_separate_invitations() {
        let (_dir, state) = fixture();
        let slugs = ["shared", "readonly", "mine", "work"]
            .map(String::from)
            .to_vec();
        let invites = handler(&state, slugs.clone()).unwrap();
        assert_eq!(invites.len(), 2);
        assert_eq!(invites[0].calendar_slug, "mine");
        assert_eq!(invites[1].calendar_slug, "work");

        rsvp::handler(
            &state,
            "mine".into(),
            "meeting".into(),
            ResponseStatus::Accepted,
        )
        .unwrap();
        let pending = handler(&state, slugs).unwrap();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].calendar_slug, "work");
    }

    #[test]
    fn rejects_direct_responses_on_shared_and_read_only_calendars() {
        let (_dir, state) = fixture();
        for slug in ["shared", "readonly"] {
            let calendar = Calendar::from(&state.caldir().calendar(slug).unwrap());
            assert!(!calendar.can_rsvp);
            assert_eq!(calendar.email.as_deref(), Some("me@example.com"));

            let error = rsvp::handler(
                &state,
                slug.into(),
                "meeting".into(),
                ResponseStatus::Accepted,
            )
            .unwrap_err();
            assert_eq!(error.kind, RpcErrorKind::InvalidInput);
            assert!(state.events(slug).unwrap()[0].is_pending_invite_for("me@example.com"));
        }
    }
}
