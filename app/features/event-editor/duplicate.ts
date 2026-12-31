/*
 * Duplicating an event opens the new-event popover with a copy, so saving goes
 * through the normal create path and the copy gets a fresh UID. Series ask first.
 */
import { signal, untracked } from "nsh"

import {
  canCreate,
  defaultCalendarId,
  openDraftPopover,
  promptToConnect,
} from "@/features/compose/draft"

import { getStoredEvent } from "@/api/internal"
import type { CalendarEvent, Recurrence } from "@/models/cal-events"
import { conferenceForCalendar } from "@/models/conference"
import { isEventReadonly } from "@/models/event-utils"
import { calendars } from "@/stores/calendar"

import { eventColorForCalendar } from "./event-colors"

const pending = signal<CalendarEvent | null>(null)

export const pendingDuplicate = () => pending()
export const closeDuplicateDialog = () => pending.set(null)

function openDuplicateDraft(source: CalendarEvent, recurrence: Recurrence | null) {
  const list = untracked(calendars)
  const targetSlug = list.some((c) => c.slug === source.calendarSlug && !c.readOnly)
    ? source.calendarSlug
    : untracked(defaultCalendarId)
  if (!targetSlug) {
    promptToConnect()
    return
  }
  const targetCalendar = list.find((c) => c.slug === targetSlug)

  openDraftPopover(
    {
      summary: source.summary,
      availability: source.availability,
      description: source.description,
      start: source.start,
      end: source.end,
      calendarId: targetSlug,
      location: source.location,
      url: source.url,
      recurrence,
      attendees: [...source.attendees],
      conference: conferenceForCalendar(source.conference, targetCalendar),
      color: eventColorForCalendar(source.color, targetCalendar),
    },
    [...source.reminders],
  )
}

/** Plain events open the draft directly; series ask which occurrences to copy. */
export function triggerDuplicate(event: CalendarEvent) {
  if (isEventReadonly(event, untracked(calendars))) return
  if (!untracked(canCreate)) {
    promptToConnect()
    return
  }
  if (event.recurringEventId || event.recurrence) {
    pending.set(event)
    return
  }
  openDuplicateDraft(event, null)
}

export function duplicateThis() {
  const event = untracked(pending)
  if (!event) return
  closeDuplicateDialog()
  // A single occurrence becomes a standalone event.
  openDuplicateDraft(event, null)
}

export function duplicateFuture() {
  const event = untracked(pending)
  if (!event) return
  closeDuplicateDialog()
  // A new series anchored at this occurrence; the original is left untouched.
  openDuplicateDraft(event, event.masterRecurrence ?? event.recurrence)
}

export async function duplicateAll() {
  const event = untracked(pending)
  if (!event) return
  closeDuplicateDialog()
  // From the master, so the anchor date and rule stay intact.
  if (event.recurringEventId) {
    try {
      const master = await getStoredEvent({
        calendarSlug: event.calendarSlug,
        id: event.recurringEventId,
      })
      if (master) {
        openDuplicateDraft(
          master,
          master.recurrence ?? master.masterRecurrence ?? event.masterRecurrence,
        )
        return
      }
    } catch (error) {
      console.error("get_event (duplicate master) failed:", error)
    }
  }
  openDuplicateDraft(event, event.recurrence ?? event.masterRecurrence)
}
