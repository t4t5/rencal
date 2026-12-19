mod conference;
mod event_color;
mod helpers;
mod ics_file;
mod types;

mod check_provider_connection;
mod connect_provider;
mod connect_provider_with_credentials;
mod create_event;
mod create_local_calendar;
mod delete_account;
mod delete_calendar;
mod delete_event;
mod delete_recurring_series;
mod discard;
mod find_event;
mod get_config;
mod get_event;
mod get_provider_connect_info;
mod import_ics;
mod list_calendars;
mod list_contacts;
mod list_events;
mod list_invites;
mod list_providers;
mod preview_ics;
mod rename_calendar;
mod rsvp;
mod search_events;
mod set_calendar_color;
mod set_config;
mod split_recurring_series_at;
mod sync;
#[cfg(all(test, unix))]
mod sync_fixture;
mod sync_preview;
mod update_event;

pub use types::{
    CaldirSettings, Calendar, CalendarEvent, Contact, CreateEventInput, CredentialFieldInput,
    CredentialsConnectResult, IcsImportResult, IcsImportTarget, IcsPreview, ProviderConnectInfo,
    ResponseStatus, SplitRecurringSeriesInput, SyncFailure, SyncPreviewResult, TimeFormat,
    UpdateEventInput,
};

use nsh_core::element::JsError;
use nsh_core::prelude::*;

use crate::host::AppHandle;
use crate::state::ProviderInfo;
use crate::{run_async, run_sync};

/// Calendar, event, provider, sync, and caldir configuration operations.
#[module]
pub struct Caldir;

// Handlers take `&AppState`. Most are plain `fn`s: they block on disk I/O
// and never await. The few that talk to a provider are `async` and must not
// hold `state.caldir()` across an `.await` (the guard is `!Send`, so that is
// a compile error rather than a stall).
#[module]
impl Caldir {
    /// Lists all configured calendars.
    pub async fn list_calendars() -> Result<Vec<Calendar>, JsError> {
        run_sync(|svc| list_calendars::handler(&svc.state)).await
    }

    /// Lists known attendee contacts from local events.
    pub async fn list_contacts() -> Result<Vec<Contact>, JsError> {
        run_sync(|svc| list_contacts::handler(&svc.state)).await
    }

    /// Lists events overlapping `[start, end)` in the requested calendars.
    pub async fn list_events(
        calendar_slugs: Vec<String>,
        start: String,
        end: String,
    ) -> Result<Vec<CalendarEvent>, JsError> {
        run_sync(move |svc| list_events::handler(&svc.state, calendar_slugs, start, end)).await
    }

    /// Fetches a single stored event by calendar slug and event id.
    pub async fn get_event(
        calendar_slug: String,
        event_id: String,
    ) -> Result<Option<CalendarEvent>, JsError> {
        run_sync(move |svc| get_event::handler(&svc.state, calendar_slug, event_id)).await
    }

    /// Finds an event by UID (and optional recurrence id) across all calendars.
    pub async fn find_event(
        uid: String,
        recurrence_id: Option<String>,
    ) -> Result<Option<CalendarEvent>, JsError> {
        run_sync(move |svc| find_event::handler(&svc.state, uid, recurrence_id)).await
    }

    /// Creates an event and returns the stored record.
    pub async fn create_event(input: CreateEventInput) -> Result<CalendarEvent, JsError> {
        run_sync(move |svc| create_event::handler(&svc.state, input)).await
    }

    /// Replaces an existing stored event (optionally moving calendars).
    pub async fn update_event(input: UpdateEventInput) -> Result<(), JsError> {
        run_sync(move |svc| update_event::handler(&svc.state, input)).await
    }

    /// Deletes a single event or recurrence override.
    pub async fn delete_event(calendar_slug: String, event_id: String) -> Result<(), JsError> {
        run_sync(move |svc| delete_event::handler(&svc.state, calendar_slug, event_id)).await
    }

    /// Deletes an entire recurring series and its overrides.
    pub async fn delete_recurring_series(
        calendar_slug: String,
        uid: String,
    ) -> Result<(), JsError> {
        run_sync(move |svc| delete_recurring_series::handler(&svc.state, calendar_slug, uid)).await
    }

    /// Splits a recurring series at one instance and returns the new master.
    pub async fn split_recurring_series_at(
        input: SplitRecurringSeriesInput,
    ) -> Result<CalendarEvent, JsError> {
        run_sync(move |svc| split_recurring_series_at::handler(&svc.state, input)).await
    }

    /// Previews calendars and events in an `.ics` file without importing.
    pub async fn preview_ics(path: String) -> Result<IcsPreview, JsError> {
        run_sync(move |_| preview_ics::handler(path)).await
    }

    /// Imports selected calendars from an `.ics` file.
    pub async fn import_ics(
        path: String,
        targets: Vec<IcsImportTarget>,
    ) -> Result<IcsImportResult, JsError> {
        run_sync(move |svc| import_ics::handler(&svc.state, path, targets)).await
    }

    /// Searches events matching `query` across `calendar_slugs`.
    pub async fn search_events(
        calendar_slugs: Vec<String>,
        query: String,
    ) -> Result<Vec<CalendarEvent>, JsError> {
        run_sync(move |svc| search_events::handler(&svc.state, calendar_slugs, query)).await
    }

    /// Lists pending invitations across `calendar_slugs`.
    pub async fn list_invites(calendar_slugs: Vec<String>) -> Result<Vec<CalendarEvent>, JsError> {
        run_sync(move |svc| list_invites::handler(&svc.state, calendar_slugs)).await
    }

    /// Updates the user's RSVP response on an event.
    pub async fn rsvp(
        calendar_slug: String,
        event_id: String,
        response: ResponseStatus,
    ) -> Result<(), JsError> {
        run_sync(move |svc| rsvp::handler(&svc.state, calendar_slug, event_id, response)).await
    }

    /// Previews pending push/pull sync changes across remote calendars.
    pub async fn sync_preview() -> Result<SyncPreviewResult, JsError> {
        run_async(|svc| async move { sync_preview::handler(&svc.state).await }).await
    }

    /// Syncs remote calendars, allowing mass deletes only for listed slugs.
    pub async fn sync(allow_mass_delete: Vec<String>) -> Result<Vec<SyncFailure>, JsError> {
        run_async(move |svc| async move { sync::handler(&svc.state, allow_mass_delete).await })
            .await
    }

    /// Discards pending local changes instead of pushing them.
    pub async fn discard() -> Result<Vec<SyncFailure>, JsError> {
        run_async(|svc| async move { discard::handler(&svc.state).await }).await
    }

    /// Lists available calendar providers.
    pub async fn list_providers() -> Result<Vec<ProviderInfo>, JsError> {
        run_sync(|svc| list_providers::handler(&svc.state)).await
    }

    /// Queries the connection flow required for `provider_name`.
    pub async fn get_provider_connect_info(
        provider_name: String,
    ) -> Result<ProviderConnectInfo, JsError> {
        run_async(move |svc| async move {
            get_provider_connect_info::handler(&svc.state, provider_name).await
        })
        .await
    }

    /// Verifies that a stored provider account can still connect.
    pub async fn check_provider_connection(
        provider_name: String,
        account: String,
    ) -> Result<(), JsError> {
        run_async(move |svc| async move {
            check_provider_connection::handler(&svc.state, provider_name, account).await
        })
        .await
    }

    /// Runs an OAuth connection flow for `provider_name` and returns added calendars.
    pub async fn connect_provider(provider_name: String) -> Result<Vec<Calendar>, JsError> {
        run_async(move |svc| async move {
            connect_provider::handler(&svc.state, AppHandle, provider_name).await
        })
        .await
    }

    /// Stops waiting on a browser sign-in; its `connect_provider` call fails.
    pub async fn cancel_provider_connect() -> Result<(), JsError> {
        run_sync(|svc| {
            svc.state.browser_sign_ins.cancel();
            Ok(())
        })
        .await
    }

    /// Submits credentials for `provider_name`.
    pub async fn connect_provider_with_credentials(
        provider_name: String,
        credentials: Vec<CredentialFieldInput>,
    ) -> Result<CredentialsConnectResult, JsError> {
        run_async(move |svc| async move {
            connect_provider_with_credentials::handler(
                &svc.state,
                AppHandle,
                provider_name,
                credentials,
            )
            .await
        })
        .await
    }

    /// Creates a new local-only calendar.
    pub async fn create_local_calendar(
        name: String,
        color: Option<String>,
    ) -> Result<Calendar, JsError> {
        run_sync(move |svc| create_local_calendar::handler(&svc.state, name, color)).await
    }

    /// Renames a calendar.
    pub async fn rename_calendar(calendar_slug: String, name: String) -> Result<(), JsError> {
        run_sync(move |svc| rename_calendar::handler(&svc.state, calendar_slug, name)).await
    }

    /// Sets a calendar's hex color.
    pub async fn set_calendar_color(calendar_slug: String, color: String) -> Result<(), JsError> {
        run_sync(move |svc| set_calendar_color::handler(&svc.state, calendar_slug, color)).await
    }

    /// Deletes a local calendar.
    pub async fn delete_calendar(calendar_slug: String) -> Result<(), JsError> {
        run_sync(move |svc| delete_calendar::handler(&svc.state, calendar_slug)).await
    }

    /// Removes a provider account's local calendars.
    pub async fn delete_account(provider_name: String, account: String) -> Result<(), JsError> {
        run_sync(move |svc| delete_account::handler(&svc.state, provider_name, account)).await
    }

    /// Reads caldir-backed settings.
    pub async fn get_caldir_settings() -> Result<CaldirSettings, JsError> {
        run_sync(|svc| get_config::get_caldir_settings(&svc.state)).await
    }

    /// Sets the preferred time format (`"24h"` or `"12h"`).
    pub async fn set_time_format(time_format: TimeFormat) -> Result<(), JsError> {
        run_sync(move |svc| set_config::set_time_format(&svc.state, time_format)).await
    }

    /// Sets default reminder offsets in minutes.
    pub async fn set_default_reminders(minutes: Vec<i32>) -> Result<(), JsError> {
        run_sync(move |svc| set_config::set_default_reminders(&svc.state, minutes)).await
    }

    /// Sets the default calendar slug for new events.
    pub async fn set_default_calendar(slug: Option<String>) -> Result<(), JsError> {
        run_sync(move |svc| set_config::set_default_calendar(&svc.state, slug)).await
    }

    /// Moves caldir's data directory.
    pub async fn set_calendar_dir(path: String) -> Result<(), JsError> {
        run_sync(move |svc| set_config::set_calendar_dir(&svc.state, path)).await
    }
}
