/*
 * Persisted settings. caldir-backed values (time format, reminders, default
 * calendar, calendar dir) are broadcast back as `caldir-config-changed` by the
 * backend after a write; config.toml-backed values are not, so their callers
 * emit `rencal-config-changed` themselves (see SettingsContext).
 */
import { Caldir, Config, type CaldirSettings } from "rencal/native"

import { normalizeCalendarGroups, type CalendarGroups } from "@/models/calendar-groups"
import { type FirstDayOfWeek, normalizeExtraTimeZones, type TimeFormat } from "@/models/event-time"

export type { CaldirSettings }

export function getCaldirSettings(): Promise<CaldirSettings> {
  return Caldir.getCaldirSettings()
}

export function setTimeFormat(timeFormat: TimeFormat): Promise<void> {
  return Caldir.setTimeFormat(timeFormat)
}

export function setDefaultReminders(minutes: number[]): Promise<void> {
  return Caldir.setDefaultReminders(minutes)
}

export function setDefaultCalendar(slug: string | null): Promise<void> {
  return Caldir.setDefaultCalendar(slug)
}

export function setCalendarDir(path: string): Promise<void> {
  return Caldir.setCalendarDir(path)
}

export function getNotificationsEnabled(): Promise<boolean> {
  return Config.getNotificationsEnabled()
}

export function setNotificationsEnabled(enabled: boolean): Promise<void> {
  return Config.setNotificationsEnabled(enabled)
}

export function getAutoSyncEnabled(): Promise<boolean> {
  return Config.getAutoSyncEnabled()
}

export function setAutoSyncEnabled(enabled: boolean): Promise<void> {
  return Config.setAutoSyncEnabled(enabled)
}

export function getFirstDayOfWeek(): Promise<FirstDayOfWeek> {
  return Config.getFirstDayOfWeek()
}

export function setFirstDayOfWeek(day: FirstDayOfWeek): Promise<void> {
  return Config.setFirstDayOfWeek(day)
}

export function getShowWeekNumbers(): Promise<boolean> {
  return Config.getShowWeekNumbers()
}

export function setShowWeekNumbers(show: boolean): Promise<void> {
  return Config.setShowWeekNumbers(show)
}

/** config.toml's `extra_time_zones`, with unknown and surplus zones dropped. */
export async function getExtraTimeZones(): Promise<string[]> {
  return normalizeExtraTimeZones(await Config.getExtraTimeZones())
}

export function setExtraTimeZones(zones: string[]): Promise<void> {
  return Config.setExtraTimeZones(normalizeExtraTimeZones(zones))
}

/** Named calendar groups from config.toml's `[groups]` table, with malformed entries dropped. */
export async function getCalendarGroups(): Promise<CalendarGroups> {
  return normalizeCalendarGroups(await Config.getGroups())
}

export function setCalendarGroups(groups: CalendarGroups): Promise<void> {
  return Config.setGroups(groups)
}

export const settings = {
  getCaldirSettings,
  setTimeFormat,
  setDefaultReminders,
  setDefaultCalendar,
  setCalendarDir,
  getNotificationsEnabled,
  setNotificationsEnabled,
  getAutoSyncEnabled,
  setAutoSyncEnabled,
  getFirstDayOfWeek,
  setFirstDayOfWeek,
  getShowWeekNumbers,
  setShowWeekNumbers,
  getExtraTimeZones,
  setExtraTimeZones,
  getCalendarGroups,
  setCalendarGroups,
} as const
