/*
 * The events in memory. The active range follows the active day; views hold the
 * ranges they show. A reload refetches what is wanted and drops the rest, so
 * `events-changed` from the backend is all that keeps this current.
 */
import { batch, computed, effect, signal, untracked } from "nsh"

import { api, getErrorMessage } from "@/api"
import { eventKey, type CalendarEvent } from "@/models/cal-events"
import {
  eventOverlapsRange,
  getStartRangeForDate,
  mergeEvents,
  subtractRanges,
  unionRanges,
} from "@/models/cal-events-range"
import type { DateRange } from "@/models/date-range"
import { subscribeViewerTzid } from "@/models/event-time"
import { toast } from "@/platform/toast"
import { activeDate, visibleSlugs } from "@/stores/calendar"

const loadedEvents = signal<CalendarEvent[]>([])
// The sheet and popover show the same editor, for either a draft or one event.
const DRAFT = Symbol("draft")
const editor = signal<string | typeof DRAFT | null>(null)
const heldRanges = new Set<DateRange>()
// Follows `wantedRange` once its events are in, so the agenda never lists a gap.
const activeRangeValue = signal<DateRange>(getStartRangeForDate(activeDate()))
const ready = signal(false)
const failed = signal(false)
let wantedRange = untracked(activeRangeValue)

export const calendarEvents = () => loadedEvents()
export const activeRange = () => activeRangeValue()
/** At least one load has succeeded. */
export const eventsReady = () => ready()
export const eventLoadFailed = () => failed()

export const activeEvent = computed(() => {
  const key = editor()
  return typeof key === "string"
    ? (loadedEvents().find((event) => eventKey(event) === key) ?? null)
    : null
})

export const setActiveEventKey = (key: string | null) => editor.set(key)
export const editingDraft = computed(() => editor() === DRAFT)
export const editDraft = () => editor.set(DRAFT)

export const setCalendarEvents = (update: (events: CalendarEvent[]) => CalendarEvent[]) =>
  loadedEvents.update(update)

/** Keeps `range` loaded until the returned function is called. */
export function holdRange(range: DateRange) {
  heldRanges.add(range)
  void reloadEvents()
  // Dropping a view needs no fetch. The next reload discards its events.
  return () => {
    heldRanges.delete(range)
  }
}

let latestLoad = 0
let loadsRunning = 0
let settled: Promise<void> = Promise.resolve()

const fetchRanges = async (ranges: readonly DateRange[], slugs: string[]) =>
  (
    await Promise.all(ranges.map((range) => api.events.list({ calendarSlugs: slugs, range })))
  ).flat()

async function runReload(load: number) {
  const slugs = untracked(visibleSlugs)
  const wanted = wantedRange
  const ranges = unionRanges([wanted, ...heldRanges])
  const events = await fetchRanges(ranges, slugs)
  // A newer load has the fresher answer.
  if (load !== latestLoad) return
  const byKey = new Map(events.map((event) => [eventKey(event), event]))
  batch(() => {
    loadedEvents.set([...byKey.values()].sort((a, b) => a.dateInfo.startMs - b.dateInfo.startMs))
    activeRangeValue.set(wanted)
    failed.set(false)
    ready.set(true)
  })
}

const track = (load: Promise<void>) => {
  const generation = latestLoad
  loadsRunning += 1
  const done = load.finally(() => void (loadsRunning -= 1))
  // Callers awaiting this particular load still see its error. Navigation
  // only waits for completion, so a failure must not reject every later jump.
  const finished = done.catch((error: unknown) => {
    if (generation !== latestLoad) return
    failed.set(true)
    toast.error("Couldn’t load events", {
      description: getErrorMessage(error, "Failed to read the calendar"),
    })
  })
  settled = Promise.all([settled, finished]).then(() => undefined)
  return done
}

export function reloadEvents() {
  return track(runReload(++latestLoad))
}

/** Resolves once every load started so far has answered. */
export const eventsSettled = () => settled

/**
 * Widens the active range, fetching only what it adds. A reload already running
 * would drop those events when it lands, so that case reloads instead.
 */
export function extendActiveRange(update: (range: DateRange) => DateRange) {
  const [extended] = unionRanges([wantedRange, update(wantedRange)])
  const added = subtractRanges([extended!], [wantedRange])
  // A failed fetch may have widened wantedRange without loading all of it.
  const retry = untracked(failed)
  if (added.length === 0 && !retry) return settled
  wantedRange = extended!
  if (retry || loadsRunning > 0) return reloadEvents()

  const load = latestLoad
  const fetchAdded = async () => {
    const slugs = untracked(visibleSlugs)
    const events = await fetchRanges(added, slugs)
    if (load !== latestLoad) return
    batch(() => {
      loadedEvents.update((current) => mergeEvents(current, events))
      activeRangeValue.update((range) => unionRanges([range, ...added])[0] ?? range)
    })
  }
  return track(fetchAdded())
}

export function startEventStore() {
  effect(() => {
    visibleSlugs()
    void reloadEvents()
  })
  // A jump next to the active range extends it; a farther one moves it, so the months
  // in between aren't loaded.
  effect(() => {
    const target = getStartRangeForDate(activeDate())
    const joined = unionRanges([wantedRange, target])
    if (joined.length > 1) {
      wantedRange = target
      void reloadEvents()
    } else {
      void extendActiveRange(() => target)
    }
  })
  api.notifications.listen("events-changed", () => void reloadEvents())
  subscribeViewerTzid(() => void reloadEvents())
}

/** The loaded events the agenda lists. */
export const agendaEvents = computed(() =>
  loadedEvents().filter((event) => eventOverlapsRange(event, activeRangeValue())),
)
