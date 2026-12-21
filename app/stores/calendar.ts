// Which calendars exist, which group shows, and the day everything centers on.
import { computed, signal } from "nsh"

import { api, type Calendar } from "@/api"
import { DEFAULT_GROUP, getVisibleCalendarSlugs } from "@/models/calendar-groups"
import { today } from "@/models/event-time"
import { localStorage } from "@/platform/local-storage"
import { Temporal } from "@/platform/temporal"
import { groups } from "@/stores/settings"

const ACTIVE_GROUP_KEY = "activeGroup"

const calendarList = signal<Calendar[]>([])
const group = signal(DEFAULT_GROUP)
const active = signal<Temporal.PlainDate>(today(), { equals: (a, b) => a.equals(b) })

export const calendars = () => calendarList()
export const activeGroup = () => group()
export const activeDate = () => active()

export const visibleSlugs = computed(() =>
  getVisibleCalendarSlugs({ calendars: calendarList(), groups: groups(), activeGroup: group() }),
)

const calendarBySlug = computed(() => new Map(calendarList().map((c) => [c.slug, c])))
export const calendarOf = (slug: string) => calendarBySlug().get(slug)

function getStoredActiveGroup(): string {
  const item = localStorage.getItem(ACTIVE_GROUP_KEY)
  if (item === null) return DEFAULT_GROUP

  try {
    const parsed: unknown = JSON.parse(item)
    return typeof parsed === "string" ? parsed : DEFAULT_GROUP
  } catch {
    return DEFAULT_GROUP
  }
}

export function setActiveGroup(name: string) {
  group.set(name)
  localStorage.setItem(ACTIVE_GROUP_KEY, JSON.stringify(name))
}

type NavigationListener = (date: Temporal.PlainDate) => void
const navigationListeners = new Set<NavigationListener>()

/** Scrollable views follow navigation here; returns how to stop. */
export function onNavigate(listener: NavigationListener) {
  navigationListeners.add(listener)
  return () => void navigationListeners.delete(listener)
}

/** Moves the active day and brings every view to it. */
export function navigateToDate(date: Temporal.PlainDate) {
  active.set(date)
  for (const listener of navigationListeners) listener(date)
}

/** Moves the active day without scrolling the views, as a scroll that reached it does. */
export const setActiveDate = (date: Temporal.PlainDate) => active.set(date)

export async function reloadCalendars() {
  calendarList.set(await api.calendars.list())
}

export async function loadCalendars() {
  group.set(getStoredActiveGroup())
  await reloadCalendars()
  api.notifications.listen("calendars-changed", () => void reloadCalendars())
}
