/* renCal's state as a view plugin hears it (`sdk/protocol.ts`). */
import { isDraftEvent } from "@/features/compose/draft-to-event"
import { isDragPreview } from "@/features/event-drag/event-drag"
import { isSelected, paintOf } from "@/views/shared/event-block"

import { eventPaint } from "@/ui/theme/event-paint"

import type { Calendar } from "@/api"
import { eventKey, type CalendarEvent } from "@/models/cal-events"
import type { DateRange } from "@/models/date-range"
import { DAY_MINUTES, epochDay, type EventTime, plainDateFromEpochDay } from "@/models/event-time"
import { getUserResponseStatus, isSpanning } from "@/models/event-utils"
import { Temporal } from "@/platform/temporal"
import type { WireBounds, WireCalendar, WireEvent, WireEventTime } from "@/sdk/protocol"

const wireTime = (time: EventTime): WireEventTime => ({
  kind: time.kind,
  value: time.value.toString(),
})

export function toWireEvent(event: CalendarEvent, calendars: Calendar[]): WireEvent {
  const { firstDay, lastDay, endDay, startLocalMinutes, endLocalMinutes } = event.dateInfo
  return {
    key: eventKey(event),
    calendarId: event.calendarSlug,
    summary: event.summary,
    description: event.description,
    location: event.location,
    url: event.url,
    start: wireTime(event.start),
    end: wireTime(event.end),
    firstDay: plainDateFromEpochDay(firstDay).toString(),
    lastDay: plainDateFromEpochDay(Math.max(firstDay, lastDay)).toString(),
    startMinutes: startLocalMinutes,
    endMinutes: (endDay - firstDay) * DAY_MINUTES + endLocalMinutes,
    status: event.status,
    availability: event.availability,
    rsvp: getUserResponseStatus(event, calendars),
    transient: isDraftEvent(event) ? "draft" : isDragPreview(event) ? "drag-preview" : null,
    selected: isSelected(event),
    spanning: isSpanning(event),
    paint: paintOf(event),
  }
}

/** The events overlapping `range`, in start order. */
export function eventsInRange(
  events: readonly CalendarEvent[],
  range: DateRange,
  calendars: Calendar[],
): WireEvent[] {
  const first = epochDay(range.start)
  const last = epochDay(range.end)
  return events
    .filter((event) => event.dateInfo.lastDay >= first && event.dateInfo.firstDay < last)
    .toSorted((a, b) => a.dateInfo.startMs - b.dateInfo.startMs)
    .map((event) => toWireEvent(event, calendars))
}

export const toWireCalendar = (calendar: Calendar, visible: boolean): WireCalendar => ({
  id: calendar.slug,
  name: calendar.name || calendar.slug,
  color: eventPaint(calendar.color ?? null).color,
  visible,
})

const MIN_PLUGIN_YEAR = 1
const MAX_PLUGIN_YEAR = 9999
/** Caps how far a plugin can ask renCal to expand recurring events at once. */
export const MAX_PLUGIN_HOLD_DAYS = 800

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

export function parsePluginDate(value: unknown): Temporal.PlainDate {
  if (typeof value !== "string") throw new RangeError("expected an ISO date string")
  const date = Temporal.PlainDate.from(value)
  if (date.year < MIN_PLUGIN_YEAR || date.year > MAX_PLUGIN_YEAR) {
    throw new RangeError(`date out of supported range: ${value}`)
  }
  return date
}

/** Validates a plugin's `holdRange` payload. An empty range (`start === end`) returns null. */
export function parsePluginHoldRange(data: unknown): DateRange | null {
  if (!isRecord(data)) throw new RangeError("expected a range object")
  const start = parsePluginDate(data.start)
  const end = parsePluginDate(data.end)
  const days = epochDay(end) - epochDay(start)
  if (days < 0) throw new RangeError("holdRange end precedes start")
  if (days > MAX_PLUGIN_HOLD_DAYS) {
    throw new RangeError(`holdRange exceeds ${MAX_PLUGIN_HOLD_DAYS} days`)
  }
  return days === 0 ? null : { start, end }
}

function parsePluginBounds(value: unknown): WireBounds {
  if (!isRecord(value)) throw new RangeError("expected a bounds object")
  const { x, y, width, height } = value
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 0 ||
    height < 0
  ) {
    throw new RangeError("invalid bounds")
  }
  return { x, y, width, height }
}

export function parsePluginOpenEvent(data: unknown): { key: string; bounds: WireBounds } {
  if (!isRecord(data) || typeof data.key !== "string" || data.key.length === 0) {
    throw new RangeError("expected an event key")
  }
  return { key: data.key, bounds: parsePluginBounds(data.bounds) }
}

export function parsePluginCopyText(data: unknown): string {
  if (
    !isRecord(data) ||
    typeof data.text !== "string" ||
    !data.text.trim() ||
    data.text.length > 65536
  ) {
    throw new RangeError("expected up to 65536 characters to copy")
  }
  return data.text
}

export function parsePluginSessionValue(data: unknown): string | null {
  if (!isRecord(data)) throw new RangeError("expected a session payload")
  if (data.value === null) return null
  if (typeof data.value !== "string") throw new RangeError("expected a string or null session")
  return data.value
}
