/*
 * The event being composed: from the sidebar's natural-language input or in the
 * new-event popover. Views show it through `draftCalEvent()` once the card
 * or popover opens. To open the popover from a view:
 *
 *   await anchorPopover(cellRef, press)    // features/event-editor/popover.ts
 *   openDraftPopover({ start, end })
 */
import { batch, computed, signal, untracked } from "nsh"

import { setActiveEventKey, editDraft, editingDraft } from "@/features/event-editor/editor-state"
import { requestSync } from "@/features/sync/sync"

import { api, getErrorMessage } from "@/api"
import {
  type CalendarEvent,
  type EventAttendee,
  type EventAvailability,
  reconcileOptimisticCreate,
  type Recurrence,
  rollbackOptimisticCreate,
} from "@/models/cal-events"
import type { EventConference } from "@/models/conference"
import {
  addMinutes,
  computeEventDateInfo,
  dateInViewerZone,
  DEFAULT_DURATION_MINS,
  type EventTime,
  nowZoned,
} from "@/models/event-time"
import { logger } from "@/platform/logger"
import { toast } from "@/platform/toast"
import { calendars, navigateToDate } from "@/stores/calendar"
import { reloadEvents, setCalendarEvents } from "@/stores/events"
import { defaultCalendar, defaultReminders } from "@/stores/settings"

import { draftToCalendarEvent } from "./draft-to-event"
import { parseEventText } from "./magic-parser"

export interface DraftEvent {
  availability: EventAvailability
  summary: string
  description: string | null
  start: EventTime
  end: EventTime
  calendarId: string | null
  location: string | null
  url: string | null
  recurrence: Recurrence | null
  attendees: EventAttendee[]
  conference: EventConference | null
  color: string | null
}

const PARSE_DELAY_MS = 300

/** Now in the viewer's zone, rounded up to the next whole hour. */
function closestNextHour(): EventTime {
  const advanced = addMinutes(nowZoned(), 60)
  if (advanced.kind !== "datetime_zoned") return advanced
  return {
    kind: "datetime_zoned",
    value: advanced.value.with({
      minute: 0,
      second: 0,
      millisecond: 0,
    }),
  }
}

export const defaultCalendarId = computed(() => {
  const editable = calendars().filter((calendar) => !calendar.readOnly)
  return (
    editable.find((calendar) => calendar.slug === defaultCalendar())?.slug ??
    editable[0]?.slug ??
    null
  )
})

function emptyDraft(): DraftEvent {
  const start = closestNextHour()
  return {
    summary: "",
    availability: "busy",
    description: null,
    start,
    end: addMinutes(start, DEFAULT_DURATION_MINS),
    calendarId: untracked(defaultCalendarId),
    location: null,
    url: null,
    recurrence: null,
    attendees: [],
    conference: null,
    color: null,
  }
}

const drafting = signal(false)
const draft = signal<DraftEvent>(emptyDraft())
const reminders = signal<number[]>([])
const typed = signal("")
const held = signal<{ event: DraftEvent; reminders: number[] } | null>(null)

export const isDrafting = () => drafting()
export const draftPopoverOpen = editingDraft
export const draftEvent = () => held()?.event ?? draft()
export const draftReminders = () => held()?.reminders ?? reminders()
export const draftText = () => typed()
export const draftCardOpen = computed(() => isDrafting() && draftText() !== "")
export const draftCalEvent = computed(() =>
  draftCardOpen() || draftPopoverOpen() ? draftToCalendarEvent(draftEvent()) : null,
)

/** Keeps showing this draft after it's been created, for the fly animation. */
export const holdDraft = () =>
  held.set({ event: untracked(draft), reminders: untracked(reminders) })
export const releaseDraft = () => held.set(null)

export const setDraftReminders = (next: number[]) => reminders.set(next)

export function updateDraft(change: Partial<DraftEvent>) {
  const previous = draft().start
  draft.update((current) => ({ ...current, ...change }))
  // Follow a date edited in the sidebar, including one parsed from its text.
  if (change.start && isDrafting()) {
    const date = dateInViewerZone(change.start)
    if (!date.equals(dateInViewerZone(previous))) navigateToDate(date)
  }
}

let parseTimer: ReturnType<typeof setTimeout> | undefined
let hasParsedTime = false

export function setDraftText(text: string) {
  typed.set(text)
  if (!hasParsedTime) updateDraft({ summary: text })

  clearTimeout(parseTimer)
  parseTimer = setTimeout(flushDraftText, PARSE_DELAY_MS)
}

function cancelParse() {
  clearTimeout(parseTimer)
  parseTimer = undefined
}

function flushDraftText() {
  if (parseTimer === undefined) return
  cancelParse()
  const parsed = parseEventText(untracked(typed))
  hasParsedTime = parsed.start !== null || parsed.recurrence !== null || parsed.location !== null
  updateDraft({
    summary: parsed.summary,
    recurrence: parsed.recurrence,
    location: parsed.location,
    ...(parsed.start && {
      start: parsed.start,
      end: parsed.end ?? addMinutes(parsed.start, DEFAULT_DURATION_MINS),
    }),
  })
}

export function resetDraft() {
  cancelParse()
  hasParsedTime = false
  batch(() => {
    draft.set(emptyDraft())
    reminders.set(untracked(defaultReminders))
  })
}

/** Starts composing in the sidebar. */
export function startDrafting() {
  if (!untracked(canCreate)) {
    promptToConnect()
    return
  }
  resetDraft()
  drafting.set(true)
}

export function stopDrafting() {
  drafting.set(false)
}

/** Opens the new-event popover; only one of it and the edit popover shows. */
export function openDraftPopover(change: Partial<DraftEvent> = {}, withReminders?: number[]) {
  if (!untracked(canCreate)) {
    promptToConnect()
    return
  }
  cancelParse()
  batch(() => {
    drafting.set(false)
    draft.set({ ...emptyDraft(), ...change })
    reminders.set(withReminders ?? untracked(defaultReminders))
    editDraft()
  })
}

export function closeDraftPopover() {
  if (!untracked(editingDraft)) return
  setActiveEventKey(null)
  resetDraft()
}

export async function createDraftEvent(onBeforeCreate?: (start: EventTime) => void) {
  // Enter and Add Event can beat the timer. The animation and save need the same draft.
  flushDraftText()
  const event = untracked(draft)
  const eventReminders = untracked(reminders)
  const calendarSlug = event.calendarId
  if (!calendarSlug) return
  onBeforeCreate?.(event.start)

  const optimistic: CalendarEvent = {
    id: crypto.randomUUID(),
    recurringEventId: null,
    summary: event.summary,
    description: event.description,
    location: event.location,
    url: event.url,
    start: event.start,
    end: event.end,
    dateInfo: computeEventDateInfo(event.start, event.end),
    status: "confirmed",
    availability: event.availability,
    recurrence: event.recurrence,
    masterRecurrence: null,
    reminders: eventReminders,
    organizer: null,
    attendees: event.attendees,
    conference: event.conference,
    calendarSlug: calendarSlug,
    color: event.color,
    updated: null,
  }
  setCalendarEvents((events) => [...events, optimistic])

  logger.info("Create event:", event)
  resetDraft()
  typed.set("")

  let created: CalendarEvent
  try {
    created = await api.events.create({
      calendarSlug: calendarSlug,
      summary: event.summary,
      availability: event.availability,
      description: event.description,
      location: event.location,
      url: event.url,
      start: event.start,
      end: event.end,
      recurrence: event.recurrence,
      reminders: eventReminders,
      attendees: event.attendees,
      conference: event.conference,
      color: event.color,
    })
  } catch (error) {
    setCalendarEvents((events) => rollbackOptimisticCreate(events, optimistic))
    toast.error("Failed to create event", {
      description: getErrorMessage(error, "Failed to create event"),
    })
    console.error("create_event failed:", error)
    return
  }

  // create_event returns only the master VEVENT; refetch to expand the instances.
  if (event.recurrence) await reloadEvents()
  else setCalendarEvents((events) => reconcileOptimisticCreate(events, optimistic, created))
  void requestSync()
}

export const canCreate = computed(() => calendars().some((calendar) => !calendar.readOnly))

const connectPrompt = signal(false)

export const connectPromptOpen = () => connectPrompt()
export const closeConnectPrompt = () => connectPrompt.set(false)

/** No writable calendar: ask the user to connect one. */
export const promptToConnect = () => connectPrompt.set(true)
