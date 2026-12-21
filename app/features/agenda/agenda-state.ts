/*
 * The sidebar's agenda: its rows, the keyboard's selected row, and the ghost
 * section for a day with no events. `Agenda.tsx` owns the list; everything else
 * that moves it comes through here.
 */
import { computed, linkedSignal, signal, untracked, type ViewRef } from "nsh"

import { draftCalEvent } from "@/features/compose/draft"
import { setActiveEventKey } from "@/features/event-editor/editor-state"
import { anchorPopover } from "@/features/event-editor/popover"

import { eventKey, type CalendarEvent } from "@/models/cal-events"
import { eventOverlapsRange } from "@/models/cal-events-range"
import { dateInViewerZone, epochDay, plainDateFromEpochDay } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"
import { activeDate, activeGroup, navigateToDate, setActiveDate } from "@/stores/calendar"
import { viewerTzid } from "@/stores/clock"
import { activeRange, calendarEvents, eventsSettled, setCalendarEvents } from "@/stores/events"

import {
  type AgendaItem,
  agendaItems,
  type AgendaRow,
  buildAgendaRows,
  keepUnchangedRows,
  rowIndexOf,
  stepAgendaItem,
} from "./agenda-rows"

// Keep a section for the day we jumped to, even when its events haven't
// loaded. Regrouping starts at the current date. Scrolling doesn't move it.
const jumpDay = linkedSignal<number | null>(() => {
  activeGroup()
  viewerTzid()
  return epochDay(untracked(activeDate))
})
const selection = signal<AgendaItem | null>(null)

// Other views can keep extra days loaded outside the agenda's active range.
const agendaEvents = computed(() => {
  const range = activeRange()
  return calendarEvents().filter((event) => eventOverlapsRange(event, range))
})

const listedEvents = computed(() => {
  const draft = draftCalEvent()
  return draft ? [...agendaEvents(), draft] : agendaEvents()
})

export const agendaHasEvents = () => listedEvents().length > 0

export const agendaRows = computed<AgendaRow[]>((previous: AgendaRow[] | undefined) =>
  keepUnchangedRows(previous ?? [], buildAgendaRows(listedEvents(), jumpDay())),
)

export const stickyRows = computed(() =>
  agendaRows().flatMap((row, index) => (row.kind === "header" ? [index] : [])),
)

const items = computed(() => agendaItems(agendaRows()))

export const ghostDay = computed(
  () => agendaRows().find((row) => row.kind === "empty")?.day ?? null,
)
export const setAgendaTarget = (date: Temporal.PlainDate) => jumpDay.set(epochDay(date))
export const clearGhost = () => jumpDay.set(null)

export const selectedItem = () => selection()
export const clearAgendaSelection = () => selection.set(null)

// The views of the rows on screen, by event and day: what a popover opens against.
const rowViews = new Map<string, () => ViewRef | undefined>()
const rowViewKey = (item: Pick<AgendaItem, "key" | "day">) => `${item.day}:${item.key}`

/** Called by a cell for the item it shows; returns how to stop. */
export function registerRowView(
  item: Pick<AgendaItem, "key" | "day">,
  view: () => ViewRef | undefined,
) {
  const key = rowViewKey(item)
  rowViews.set(key, view)
  return () => {
    // A cell that took the item over has registered already.
    if (rowViews.get(key) === view) rowViews.delete(key)
  }
}

/** Opens the item's event against its row, or in the window's middle if it's off screen. */
export async function openAgendaItem(item: AgendaItem) {
  await anchorPopover(rowViews.get(rowViewKey(item))?.())
  setActiveEventKey(item.key)
}

/** The selected event, if it's loaded. */
export const selectedEvent = (): CalendarEvent | null => {
  const key = selection()?.key
  return key ? (calendarEvents().find((event) => eventKey(event) === key) ?? null) : null
}

type RevealListener = (index: number, direction: 1 | -1 | 0) => void
let revealRow: RevealListener = () => {}

/** How the mounted agenda scrolls a row into view; returns how to stop. */
export function onRevealRow(listener: RevealListener) {
  revealRow = listener
  return () => {
    revealRow = () => {}
  }
}

export function stepAgendaSelection(delta: 1 | -1) {
  const next = stepAgendaItem(
    untracked(items),
    untracked(selection),
    delta,
    epochDay(untracked(activeDate)),
  )
  if (!next) return
  selection.set(next)
  setActiveDate(plainDateFromEpochDay(next.day))
  revealRow(rowIndexOf(untracked(agendaRows), next), delta)
}

const addIfMissing = (events: CalendarEvent[], target: CalendarEvent) => {
  const key = eventKey(target)
  return events.some((event) => eventKey(event) === key) ? events : [...events, target]
}

// How long a jump waits for its day to load and its row to land, about a second.
const JUMP_FRAMES = 60
const nextFrame = () => new Promise(requestAnimationFrame)

const findItem = (event: CalendarEvent, day: number) => {
  const key = eventKey(event)
  const candidates = untracked(items).filter((item) => item.day === day)
  // A recurring master stands for its occurrences, which carry its key as a prefix.
  return (
    candidates.find((candidate) => candidate.key === key) ??
    (event.recurrence ? candidates.find((c) => c.key.startsWith(`${key}__`)) : undefined)
  )
}

/** Waits for the item's row to be on screen and done scrolling. */
async function rowLanded(item: AgendaItem) {
  let last: number | undefined
  for (let frame = 0; frame < JUMP_FRAMES; frame++) {
    await nextFrame()
    const y = (await rowViews.get(rowViewKey(item))?.()?.measure())?.pagePosition.y
    if (y !== undefined && y === last) return
    last = y
  }
}

/** Goes to `event`, loading its day first, and opens it against its row. */
export async function jumpToEvent(event: CalendarEvent) {
  const date = dateInViewerZone(event.start)
  const day = epochDay(date)
  navigateToDate(date)
  // The load for the new date starts in an effect, after the next render.
  let item: AgendaItem | undefined
  for (let frame = 0; frame < JUMP_FRAMES && !item; frame++) {
    await nextFrame()
    await eventsSettled()
    setCalendarEvents((events) => addIfMissing(events, event))
    item = findItem(event, day)
  }
  if (!item) return
  revealRow(rowIndexOf(untracked(agendaRows), item), 0)
  await rowLanded(item)
  await openAgendaItem(item)
}
