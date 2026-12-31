/*
 * Saving an edit. A plain event saves at once; an occurrence of a series first
 * asks whether the edit is for it alone, the ones after it, or the whole series
 * (`RecurrenceEditDialog` reads `pendingEdit`).
 */
import { computed, signal, untracked } from "nsh"

import { requestSync } from "@/features/sync/sync"

import { getErrorMessage } from "@/api"
import { getStoredEvent, splitRecurringSeriesAt } from "@/api/internal"
import { type CalendarEvent, eventKey, withDates } from "@/models/cal-events"
import { addDays } from "@/models/event-time"
import { daysToFirstOccurrence } from "@/models/rrule-utils"
import { toast } from "@/platform/toast"
import { calendarEvents, reloadEvents, setCalendarEvents } from "@/stores/events"

import { anchorRangeToRecurringMaster, type PendingEdit } from "./recurrence-edit"
import { updateAndSyncEvent } from "./save-event"

const pending = signal<PendingEdit | null>(null)
const saving = signal<readonly PendingEdit[]>([])

export const pendingEdit = () => pending()
export const closeEditDialog = () => pending.set(null)

/**
 * Recurring edits the grid draws in place of their occurrence: the one the
 * dialog asks about, then each chosen one until its save has finished.
 */
export const pendingEdits = computed((): readonly PendingEdit[] => {
  const asking = pending()
  return asking ? [...saving(), asking] : saving()
})

// Keeps the edit drawn until its save has finished, so the occurrence doesn't
// flash back to its old time while the save and reload are in flight.
async function choose(apply: (edit: PendingEdit) => Promise<void>) {
  const edit = untracked(pending)
  if (!edit) return
  closeEditDialog()
  saving.update((edits) => [...edits, edit])
  try {
    await apply(edit)
  } finally {
    saving.update((edits) => edits.filter((other) => other !== edit))
  }
}

/** The repeat field of an occurrence edits its copy of the series rule. */
export const isRuleChanged = ({ current, original }: PendingEdit) =>
  JSON.stringify(current.masterRecurrence) !== JSON.stringify(original.masterRecurrence)

const save = (current: CalendarEvent, original: CalendarEvent) =>
  updateAndSyncEvent(current, original, setCalendarEvents, requestSync)

/** Saves `current`, asking first for an occurrence of a series. */
export function requestSave(current: CalendarEvent, original: CalendarEvent) {
  // Deleted while the form was open: nothing left to save to.
  const key = eventKey(original)
  if (!untracked(calendarEvents).some((event) => eventKey(event) === key)) return

  if (current.recurringEventId !== null) {
    pending.set({ current, original })
    return
  }
  void save(current, original)
}

function reportError(error: unknown) {
  toast.error("Failed to save event", {
    description: getErrorMessage(error, "Failed to save event"),
  })
  console.error("recurring update failed:", error)
}

// The backend detects synthetic instance ids and creates an override file
// inheriting the master's metadata.
export const applyToThis = () => choose((edit) => save(edit.current, edit.original))

export const applyToFuture = () => choose(splitAtOccurrence)

export const applyToAll = () => choose(updateSeries)

async function splitAtOccurrence({ current }: PendingEdit) {
  const masterUid = current.recurringEventId
  if (!masterUid) return

  try {
    // A null rule is fine here: the split-off part becomes a single event.
    const newMaster = await splitRecurringSeriesAt({
      calendarSlug: current.calendarSlug,
      masterUid: masterUid,
      splitStart: current.start,
      splitEnd: current.end,
      newRecurrence: current.masterRecurrence,
    })

    // The split happens at this occurrence; if its day isn't in the new rule,
    // the new series starts on the rule's first day after it.
    const shift = current.masterRecurrence
      ? daysToFirstOccurrence(newMaster.start, current.masterRecurrence.rrule)
      : 0

    const updatedMaster: CalendarEvent = {
      ...withDates(newMaster, addDays(newMaster.start, shift), addDays(newMaster.end, shift)),
      summary: current.summary,
      availability: current.availability,
      description: current.description,
      location: current.location,
      url: current.url,
      reminders: current.reminders,
      conference: current.conference,
      color: current.color,
    }

    await save(updatedMaster, newMaster)
  } catch (error) {
    reportError(error)
  }
}

async function updateSeries(edit: PendingEdit) {
  const { current, original } = edit
  const masterUid = current.recurringEventId
  if (!masterUid) return

  try {
    const master = await getStoredEvent({
      calendarSlug: original.calendarSlug,
      id: masterUid,
    })
    if (!master) return

    // The occurrence's edited range on the master's anchor date, which also
    // keeps date-only values when toggling the series all-day.
    let { start, end } = anchorRangeToRecurringMaster(current, master.start)

    // A new rule replaces the old one but keeps its exceptions, and the series
    // start moves onto the new rule's first day if needed.
    let recurrence = master.recurrence
    if (isRuleChanged(edit)) {
      recurrence = current.masterRecurrence && {
        ...current.masterRecurrence,
        exdates: master.recurrence?.exdates ?? [],
        rdates: master.recurrence?.rdates ?? [],
      }
      if (recurrence) {
        const shift = daysToFirstOccurrence(start, recurrence.rrule)
        start = addDays(start, shift)
        end = addDays(end, shift)
      }
    }

    const updatedMaster: CalendarEvent = {
      ...master,
      summary: current.summary,
      availability: current.availability,
      description: current.description,
      location: current.location,
      url: current.url,
      start,
      end,
      recurrence,
      reminders: current.reminders,
      conference: current.conference,
      color: current.color,
      calendarSlug: current.calendarSlug,
    }

    await save(updatedMaster, master)

    // A series moved between calendars leaves its occurrences stale.
    if (updatedMaster.calendarSlug !== master.calendarSlug) await reloadEvents()
  } catch (error) {
    reportError(error)
  }
}
