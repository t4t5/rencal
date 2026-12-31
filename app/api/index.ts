import { agents } from "@/api/agents"
import { events } from "@/api/calendar-events"
import { calendars } from "@/api/calendars"
import { contacts } from "@/api/contacts"
import { icsFiles } from "@/api/ics-files"
import { keys } from "@/api/keys"
import { notifications } from "@/api/notifications"
import { plugins } from "@/api/plugins"
import { providers } from "@/api/providers"
import { settings } from "@/api/settings"
import { sync } from "@/api/sync"
import { themes } from "@/api/themes"
import { views } from "@/api/views"

export type { ExternalView, ExternalViewsSnapshot } from "@/api/views"

export const api = {
  events,
  calendars,
  icsFiles,
  contacts,
  providers,
  sync,
  settings,
  themes,
  views,
  keys,
  notifications,
  plugins,
  agents,
} as const

export type AppApi = typeof api

export type { Skill, SkillsStatus } from "@/api/agents"
export type {
  CreateEventParams,
  EventRange,
  EventRef,
  ListEventsParams,
  ListInvitesParams,
  SearchEventsParams,
} from "@/api/calendar-events"
export type { Calendar } from "@/api/calendars"
export type { Contact } from "@/api/contacts"
export type {
  IcsImportDestination,
  IcsImportResult,
  IcsImportTarget,
  IcsPreview,
  IcsSourceCalendar,
} from "@/api/ics-files"
export type { KeyEdit, KeysSnapshot, UserKeyBinding } from "@/api/keys"
export { getErrorMessage, type RenCalError } from "@/api/errors"
export type { NotificationSubscription } from "@/api/notifications"
export type {
  ContributionKind,
  InstalledPlugin,
  InstalledPlugins,
  PluginCatalog,
  PluginCatalogEntry,
  PluginInspection,
  PluginInstallLink,
} from "@/api/plugins"
export type { CredentialFieldInput, ProviderField, ProviderInfo } from "@/api/providers"
export type { CaldirSettings } from "@/api/settings"
export type { SyncFailure, SyncPreview } from "@/api/sync"
export type {
  ExternalTheme,
  ExternalThemeError,
  ExternalThemeFont,
  ExternalThemeFonts,
  ExternalThemesSnapshot,
  FontStyle,
  OmarchyColors,
  ThemeMode,
  ThemeSettings,
} from "@/api/themes"
export type { CalendarEvent, EventAttendee, Recurrence, ResponseStatus } from "@/models/cal-events"
export type { EventConference } from "@/models/conference"
export type { EventTime, FirstDayOfWeek, TimeFormat } from "@/models/event-time"
