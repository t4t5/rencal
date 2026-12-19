// The typed contract with native/src/routes: `Router` mirrors dispatch.rs, the types mirror Rust's.
import { createProxy, type InferCommandOutput } from "./proxy"

export type Appearance = "light" | "dark"

export type CaldirSettings = {
  time_format: TimeFormat
  default_reminders: number[]
  default_calendar: string | null
  /**
   * Tildified for display.
   */
  calendar_dir: string
}

export type Calendar = {
  slug: string
  name: string | null
  color: string | null
  provider: string | null
  account: string | null
  /**
   * The user's invitee address, which may differ from `account` (e.g. CalDAV logins).
   */
  email: string | null
  read_only: boolean | null
}

export type CalendarEvent = {
  id: string
  recurring_event_id: string | null
  summary: string
  description: string | null
  location: string | null
  url: string | null
  start: RpcEventTime
  end: RpcEventTime
  status: EventStatus
  availability: EventAvailability
  recurrence: RpcRecurrence | null
  master_recurrence: RpcRecurrence | null
  reminders: number[]
  organizer: EventAttendee | null
  attendees: EventAttendee[]
  conference: EventConference | null
  calendar_slug: string
  color: string | null
  /**
   * RFC 3339 timestamp of the event's last modification (DTSTAMP/LAST-MODIFIED).
   * Used by the frontend to cheaply detect content changes for reload dedup.
   */
  updated: string | null
}

export type CommandInvocation = {
  /**
   * A command id, optionally with its first argument: `date.next:day`.
   */
  command: string
  /**
   * Fills the command's first argument.
   */
  value: string | null
  /**
   * Arguments by name.
   */
  args: Partial<{ [key in string]: string }>
}

export type CommandOutcome =
  /**
   * `result` is JSON text, or `None` when the command returns nothing.
   */
  { status: "ok"; result: string | null } | { status: "error"; message: string }

export type CommandRequest = { id: number; invocation: CommandInvocation }

export type ConferenceProvider = "google" | "outlook" | "proton"

export type Contact = { email: string; name: string | null; count: number; last_seen: string }

/**
 * What a plugin adds to renCal, as the plugin catalog lists it. Fonts count
 * as part of a theme.
 */
export type ContributionKind =
  | "theme"
  /**
   * Runs a provider binary on the user's computer.
   */
  | "provider"
  /**
   * Runs a script inside renCal.
   */
  | "view"

/**
 * Input for creating an event
 */
export type CreateEventInput = {
  calendar_slug: string
  availability: EventAvailability
  summary: string
  description: string | null
  location: string | null
  url: string | null
  start: RpcEventTime
  end: RpcEventTime
  recurrence: RpcRecurrence | null
  reminders: number[]
  attendees: EventAttendee[]
  conference: EventConference | null
  /**
   * The event's own color as hex; `None` uses the calendar's.
   */
  color: string | null
}

export type CredentialFieldInput = { id: string; value: string }

/**
 * Result of submitting a credentials form: the provider either finished
 * connecting or asked for another form (e.g. a 2FA code).
 */
export type CredentialsConnectResult =
  | { status: "done"; calendars: Calendar[] }
  | { status: "needs_credentials"; fields: ProviderField[] }

export type EventAttendee = {
  name: string | null
  email: string
  response_status: ResponseStatus | null
}

/**
 * Whether the event blocks time (TRANSP: OPAQUE) or leaves it free (TRANSPARENT).
 */
export type EventAvailability = "busy" | "free"

export type EventConference =
  | { status: "requested"; provider: ConferenceProvider }
  | { status: "live"; provider: ConferenceProvider; url: string }

export type EventDeepLink = { uid: string; recurrence_id: string | null }

export type EventStatus = "confirmed" | "tentative" | "cancelled"

export type ExternalTheme = {
  id: string
  /**
   * Loose themes use `@name` (or the filename as fallback).
   */
  name: string
  css: string
  source: ExternalThemeSource
  /**
   * Loose themes use `@appearance` (dark if missing).
   */
  appearance: Appearance
}

export type ExternalThemeError = { package: string; message: string }

export type ExternalThemeFont = { family: string; weight: number; style: FontStyle; data: string }

export type ExternalThemeFonts = { fonts: ExternalThemeFont[] }

export type ExternalThemeSource = { kind: "loose" } | { kind: "plugin"; id: string }

export type ExternalThemesSnapshot = { themes: ExternalTheme[]; errors: ExternalThemeError[] }

export type ExternalView = {
  /**
   * `<plugin-id>/<view-id>`.
   */
  id: string
  plugin_id: string
  name: string
  /**
   * The absolute path of the view's NSH bundle; `null` for a view with
   * only a React script, which this renCal can't run.
   */
  bundle: string | null
}

export type ExternalViewsSnapshot = { views: ExternalView[] }

/**
 * RPC mirror of `rencal_config::FirstDayOfWeek` (the config crate stays free
 * of specta so the notifier daemon can depend on it).
 */
export type FirstDayOfWeek = "monday" | "sunday"

export type FontStyle = "normal" | "italic" | "oblique"

export type IcsImportDestination =
  | { kind: "existing"; calendar_slug: string }
  | { kind: "new"; name: string; color: string | null }

export type IcsImportResult = {
  imported_count: number
  /**
   * Already in the target calendar (same UID), so left alone.
   */
  duplicate_count: number
  /**
   * Set when exactly one event was imported, so the UI can show it.
   */
  event: CalendarEvent | null
}

export type IcsImportTarget = { source: number; destination: IcsImportDestination }

export type IcsPreview = {
  file_name: string
  calendars: IcsSourceCalendar[]
  /**
   * The file's only event (a series counts as one), e.g. an invite.
   */
  event: CalendarEvent | null
  /**
   * Events that couldn't be read and won't be imported.
   */
  skipped_count: number
}

/**
 * A calendar found in an .ics file. Its index is the `source` of an import target.
 */
export type IcsSourceCalendar = {
  name: string
  color: string | null
  event_count: number
  first_start: RpcEventTime
  last_start: RpcEventTime
  /**
   * Some events have an organizer or guests.
   */
  has_guests: boolean
}

export type InstalledPlugin = {
  id: string
  name: string
  /**
   * From the installed manifest, for plugins the catalog doesn't list.
   */
  description: string | null
  contributions: ContributionKind[]
  /**
   * Local checkouts only: their `preview.png` as a `data:` URL.
   */
  preview_url: string | null
  repo: string | null
  local_dir: string | null
  version: string | null
  update_version: string | null
  error: string | null
}

export type InstalledPlugins = { plugins: InstalledPlugin[]; errors: string[] }

export type KeyBinding = {
  keys: string
  /**
   * `None` unbinds the key.
   */
  action: string | null
}

/**
 * A change to one key's entry.
 */
export type KeyEdit =
  /**
   * `keys = "action"`
   */
  | { kind: "bind"; keys: string; action: string }
  /**
   * `keys = false`
   */
  | { kind: "unbind"; keys: string }
  /**
   * Removes the entry, so the key's default applies again.
   */
  | { kind: "clear"; keys: string }

/**
 * `error` describes a file that couldn't be read; its bindings are then
 * empty, and the frontend keeps the last good ones.
 */
export type KeysSnapshot = { bindings: KeyBinding[]; error: string | null }

export type OmarchyColors = {
  mode: OmarchyMode
  /**
   * Active theme slug (e.g. `tokyo-night`), if resolvable.
   */
  name: string | null
  background: string
  foreground: string
  bright_foreground: string
  accent: string
  red: string
  green: string
  yellow: string
  blue: string
}

export type OmarchyMode = "dark" | "light"

export type PluginCatalog = { plugins: PluginCatalogEntry[]; error: string | null }

/**
 * The catalog is a JSON array. Extra indexer metadata is ignored by the app.
 */
export type PluginCatalogEntry = {
  id: string
  name: string
  repo: string
  description: string
  tag: string
  contributions?: ContributionKind[]
  preview_url?: string | null
  stars?: number
  released_at?: string | null
}

export type PluginFontInspection = {
  family: string
  file: string
  weight: number
  style: FontStyle
}

export type PluginInspection = {
  id: string
  name: string
  description: string
  repo: string
  version: string
  min_rencal_version: string
  compatible: boolean
  themes: PluginThemeInspection[]
  fonts: PluginFontInspection[]
  providers: PluginProviderInspection[]
  views: PluginViewInspection[]
}

export type PluginInstallLink = { repo: string }

export type PluginProviderInspection = {
  slug: string
  name: string
  /**
   * This platform's release asset, or `None` when the release has none.
   */
  asset: string | null
}

export type PluginThemeInspection = { id: string; name: string; appearance: Appearance }

export type PluginViewInspection = { id: string; name: string }

export type ProviderConnectInfo = {
  step: ProviderConnectStepKind
  fields: ProviderField[]
  instructions: string | null
}

export type ProviderConnectStepKind =
  | "oauth_redirect"
  | "hosted_oauth"
  | "credentials"
  | "needs_setup"

export type ProviderField = {
  id: string
  label: string
  field_type: ProviderFieldType
  required: boolean
  help: string | null
}

export type ProviderFieldType = "text" | "password" | "url"

/**
 * A provider renCal can run, and what to show for it.
 */
export type ProviderInfo = {
  slug: string
  /**
   * From the manifest of a plugin contributing `slug`.
   */
  name: string | null
  /**
   * That plugin's icon as a `data:image/svg+xml;base64,...` URL.
   */
  icon: string | null
  /**
   * Where the binary renCal runs comes from.
   */
  source: ProviderSource
  /**
   * A `PATH` binary with this slug exists, so the caldir CLI can sync it too.
   */
  on_path: boolean
}

export type ProviderSource = { kind: "bundled" } | { kind: "plugin"; id: string } | { kind: "path" }

export type ResponseStatus = "accepted" | "declined" | "tentative" | "needs-action"

export type RpcError = { kind: RpcErrorKind; message: string }

export type RpcErrorKind =
  | "calendar_not_found"
  | "event_not_found"
  | "provider_not_found"
  | "provider_failure"
  | "invalid_input"
  | "conflict"
  | "configuration"
  | "authentication"
  | "network"
  | "rate_limited"
  | "missing_release"
  | "incompatible"
  | "invalid_package"
  | "io"
  | "internal"

/**
 * JSCalendar/RFC 8984-shaped event time. Mirrors caldir-core's `EventTime` 1:1
 * so the RPC format is lossless: zoned events keep their IANA zone identity,
 * all-day stays date-only, UTC and floating round-trip faithfully.
 */
export type RpcEventTime =
  /**
   * All-day event. ISO date "YYYY-MM-DD".
   */
  | { kind: "date"; date: string }
  /**
   * Genuine UTC instant. ISO 8601 with Z suffix.
   */
  | { kind: "datetime_utc"; instant: string }
  /**
   * Floating local time (no zone). ISO 8601 wall-clock without offset.
   */
  | { kind: "datetime_floating"; wallclock: string }
  /**
   * Wall-clock + IANA zone — the canonical shape for authored timed events.
   */
  | { kind: "datetime_zoned"; wallclock: string; tzid: string }

export type RpcRecurrence = { rrule: string; exdates: RpcEventTime[]; rdates: RpcEventTime[] }

export type Skill =
  /**
   * Building renCal plugins. Built into this binary.
   */
  | "rencal"
  /**
   * Reading and editing events with the caldir CLI. Fetched from caldir.org.
   */
  | "caldir"

export type SkillAgent = { name: string; link: SkillLink }

export type SkillLink =
  /**
   * Links to renCal's copy of the skill.
   */
  | "linked"
  /**
   * Has no link to it; installing adds one, replacing any skill of that name.
   */
  | "missing"

/**
 * The coding agents in the home directory and whether each has the skill.
 */
export type SkillStatus = {
  skill: Skill
  /**
   * False while a program the skill drives is missing (the caldir CLI).
   */
  available: boolean
  agents: SkillAgent[]
}

export type SkillsStatus = {
  /**
   * False where renCal can't link skills (Windows).
   */
  supported: boolean
  skills: SkillStatus[]
}

/**
 * Input for splitting a recurring series at a given instance.
 *
 * Truncates the master's RRULE to end before `split_start`, then creates a new
 * master starting at `split_start` (carrying the original master's other fields)
 * with `new_recurrence`. Any override files at or after `split_start` are
 * deleted (the user's "all future events" choice supersedes them).
 */
export type SplitRecurringSeriesInput = {
  calendar_slug: string
  /**
   * UID of the master event to split.
   */
  master_uid: string
  /**
   * Start time of the instance from which the new series begins.
   */
  split_start: RpcEventTime
  /**
   * End time of the new master (matches the duration the instance had).
   */
  split_end: RpcEventTime
  /**
   * Recurrence rule for the new series. None means a single non-recurring event.
   */
  new_recurrence: RpcRecurrence | null
}

/**
 * One calendar that couldn't be synced. The others still sync.
 */
export type SyncFailure = {
  /**
   * `None` when the calendar couldn't be loaded, so no slug is known.
   */
  calendar_slug: string | null
  error: RpcError
}

export type SyncPreview = {
  calendar_slug: string
  to_push_count: number
  to_push_delete_count: number
  to_pull_count: number
}

export type SyncPreviewResult = { previews: SyncPreview[]; failures: SyncFailure[] }

/**
 * RPC mirror of `rencal_config::ThemeMode`.
 */
export type ThemeMode = "system" | "single"

/**
 * RPC mirror of `rencal_config::ThemeConfig`, saved and broadcast together.
 */
export type ThemeSettings = { mode: ThemeMode; single: string; light: string; dark: string }

export type TimeFormat = "24h" | "12h"

/**
 * Input for updating an event
 */
export type UpdateEventInput = {
  id: string
  availability: EventAvailability
  calendar_slug: string
  /**
   * If set and different from calendar_slug, moves the event to this calendar
   */
  new_calendar_slug: string | null
  summary: string
  description: string | null
  location: string | null
  url: string | null
  start: RpcEventTime
  end: RpcEventTime
  recurrence: RpcRecurrence | null
  reminders: number[]
  attendees: EventAttendee[]
  conference: EventConference | null
  /**
   * The event's own color as hex; `None` uses the calendar's.
   */
  color: string | null
}

export type Router = {
  agents: {
    install_skill: (skill: Skill) => Promise<SkillsStatus>
    skills: () => Promise<SkillsStatus>
    uninstall_skill: (skill: Skill) => Promise<SkillsStatus>
  }
  caldir: {
    cancel_provider_connect: () => Promise<null>
    check_provider_connection: (providerName: string, account: string) => Promise<null>
    connect_provider: (providerName: string) => Promise<Calendar[]>
    connect_provider_with_credentials: (
      providerName: string,
      credentials: CredentialFieldInput[],
    ) => Promise<CredentialsConnectResult>
    create_event: (input: CreateEventInput) => Promise<CalendarEvent>
    create_local_calendar: (name: string, color: string | null) => Promise<Calendar>
    delete_account: (providerName: string, account: string) => Promise<null>
    delete_calendar: (calendarSlug: string) => Promise<null>
    delete_event: (calendarSlug: string, eventId: string) => Promise<null>
    delete_recurring_series: (calendarSlug: string, uid: string) => Promise<null>
    discard: () => Promise<SyncFailure[]>
    find_event: (uid: string, recurrenceId: string | null) => Promise<CalendarEvent | null>
    get_caldir_settings: () => Promise<CaldirSettings>
    get_event: (calendarSlug: string, eventId: string) => Promise<CalendarEvent | null>
    get_provider_connect_info: (providerName: string) => Promise<ProviderConnectInfo>
    import_ics: (path: string, targets: IcsImportTarget[]) => Promise<IcsImportResult>
    list_calendars: () => Promise<Calendar[]>
    list_contacts: () => Promise<Contact[]>
    list_events: (calendarSlugs: string[], start: string, end: string) => Promise<CalendarEvent[]>
    list_invites: (calendarSlugs: string[]) => Promise<CalendarEvent[]>
    list_providers: () => Promise<ProviderInfo[]>
    preview_ics: (path: string) => Promise<IcsPreview>
    rename_calendar: (calendarSlug: string, name: string) => Promise<null>
    rsvp: (calendarSlug: string, eventId: string, response: ResponseStatus) => Promise<null>
    search_events: (calendarSlugs: string[], query: string) => Promise<CalendarEvent[]>
    set_calendar_color: (calendarSlug: string, color: string) => Promise<null>
    set_calendar_dir: (path: string) => Promise<null>
    set_default_calendar: (slug: string | null) => Promise<null>
    set_default_reminders: (minutes: number[]) => Promise<null>
    set_time_format: (timeFormat: TimeFormat) => Promise<null>
    split_recurring_series_at: (input: SplitRecurringSeriesInput) => Promise<CalendarEvent>
    sync: (allowMassDelete: string[]) => Promise<SyncFailure[]>
    sync_preview: () => Promise<SyncPreviewResult>
    update_event: (input: UpdateEventInput) => Promise<null>
  }
  commands: {
    respond: (id: number, outcome: CommandOutcome) => Promise<void>
    take_pending: () => Promise<CommandRequest[]>
  }
  config: {
    get_auto_sync_enabled: () => Promise<boolean>
    get_extra_time_zones: () => Promise<string[]>
    get_first_day_of_week: () => Promise<FirstDayOfWeek>
    get_groups: () => Promise<Partial<{ [key in string]: string[] }>>
    get_notifications_enabled: () => Promise<boolean>
    get_show_week_numbers: () => Promise<boolean>
    get_theme: () => Promise<ThemeSettings>
    set_auto_sync_enabled: (enabled: boolean) => Promise<null>
    set_extra_time_zones: (zones: string[]) => Promise<null>
    set_first_day_of_week: (day: FirstDayOfWeek) => Promise<null>
    set_groups: (groups: Partial<{ [key in string]: string[] }>) => Promise<null>
    set_notifications_enabled: (enabled: boolean) => Promise<null>
    set_show_week_numbers: (show: boolean) => Promise<null>
    set_theme: (settings: ThemeSettings) => Promise<null>
  }
  keys: { edit: (edits: KeyEdit[]) => Promise<KeysSnapshot>; get: () => Promise<KeysSnapshot> }
  omarchy: { get_colors: () => Promise<OmarchyColors | null> }
  platform: {
    take_pending_event_links: () => Promise<EventDeepLink[]>
    take_pending_ics_file: () => Promise<string | null>
    take_pending_plugin_install: () => Promise<PluginInstallLink | null>
  }
  plugins: {
    catalog: () => Promise<PluginCatalog>
    install: (repo: string) => Promise<PluginInspection>
    list: () => Promise<InstalledPlugins>
    uninstall: (id: string) => Promise<null>
  }
  themes: {
    list_external: () => Promise<ExternalThemesSnapshot>
    load_fonts: (themeId: string) => Promise<ExternalThemeFonts>
  }
  views: { list_external: () => Promise<ExternalViewsSnapshot> }
}

export const createRpcProxy = () => createProxy<Router>()
export type { InferCommandOutput }
