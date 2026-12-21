/*
 * App-facing calendar event operations. This is the only place that turns app
 * event values (EventTime, Recurrence, EventConference) into their RPC wire
 * shapes and back, so callers never see RpcEventTime or the generated
 * CalendarEvent. Failures are left as `unknown` for `@/api/errors`.
 */
import { Caldir, type CreateEventInput as RpcCreateEventInput } from "rencal/native"

import { recurrenceToRpc, rpcToCalendarEvent, rpcToCalendarEvents } from "@/api/wire/cal-events"
import { conferenceToRpc } from "@/api/wire/conference"
import { toRpcEventTime } from "@/api/wire/event-time"
import {
  type CalendarEvent,
  type EventAttendee,
  type EventAvailability,
  type Recurrence,
  type ResponseStatus,
} from "@/models/cal-events"
import type { EventConference } from "@/models/conference"
import { getViewerTzid, type EventTime } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"

/** A calendar-scoped event identity. Event ids are opaque. */
export type EventRef = Pick<CalendarEvent, "calendarSlug" | "id">

export interface EventRange {
  start: Temporal.PlainDate
  end: Temporal.PlainDate
}

export interface ListEventsParams {
  calendarSlugs: string[]
  /** Viewer-zone day boundaries in the half-open interval `[start, end)`. */
  range: EventRange
}

export interface SearchEventsParams {
  calendarSlugs: string[]
  query: string
}

export interface ListInvitesParams {
  calendarSlugs: string[]
}

/** The complete editable record used by the app's legacy replacement path. */
export interface EventReplacement {
  availability: EventAvailability
  summary: string
  description: string | null
  location: string | null
  url: string | null
  start: EventTime
  end: EventTime
  recurrence: Recurrence | null
  reminders: number[]
  attendees: EventAttendee[]
  conference: EventConference | null
  /** The event's own color as hex; `null` uses the calendar's. */
  color: string | null
}

/**
 * Event creation parameters. Optional values have explicit, side-effect-free
 * defaults: nullable fields become `null`, and collections become `[]`.
 */
export interface CreateEventParams {
  /** Whether the event blocks time; defaults to busy. */
  availability?: EventAvailability
  calendarSlug: string
  summary: string
  start: EventTime
  end: EventTime
  description?: string | null
  location?: string | null
  url?: string | null
  recurrence?: Recurrence | null
  reminders?: number[]
  attendees?: EventAttendee[]
  conference?: EventConference | null
  color?: string | null
}

export interface ReplaceEventInput extends EventReplacement {
  id: string
  calendarSlug: string
  /** If set and different from `calendarSlug`, moves the event to this calendar. */
  newCalendarSlug: string | null
}

/**
 * Splits a recurring series at one instance: the master's rule ends before
 * `splitStart` and a new master starting there carries `newRecurrence`
 * (null for a single non-recurring event). Returns the new master.
 */
export interface SplitRecurringSeriesInput {
  calendarSlug: string
  masterUid: string
  splitStart: EventTime
  splitEnd: EventTime
  newRecurrence: Recurrence | null
}

function eventInputToRpc(input: EventReplacement): Omit<RpcCreateEventInput, "calendarSlug"> {
  return {
    summary: input.summary,
    availability: input.availability,
    description: input.description,
    location: input.location,
    url: input.url,
    start: toRpcEventTime(input.start),
    end: toRpcEventTime(input.end),
    recurrence: input.recurrence ? recurrenceToRpc(input.recurrence) : null,
    reminders: input.reminders,
    attendees: input.attendees,
    conference: conferenceToRpc(input.conference),
    color: input.color,
  }
}

/** Convert a viewer-zone day boundary to the UTC instant expected by the backend. */
function plainDateToUtcInstant(date: Temporal.PlainDate): string {
  return date.toZonedDateTime(getViewerTzid()).toInstant().toString()
}

/** Events overlapping `[start, end)` in viewer-zone days. Malformed events are skipped. */
export async function listEvents({
  calendarSlugs,
  range,
}: ListEventsParams): Promise<CalendarEvent[]> {
  if (calendarSlugs.length === 0) return []
  const events = await Caldir.listEvents(
    calendarSlugs,
    plainDateToUtcInstant(range.start),
    plainDateToUtcInstant(range.end),
  )
  return rpcToCalendarEvents(events)
}

export async function getStoredEvent(ref: EventRef): Promise<CalendarEvent | null> {
  const event = await Caldir.getEvent(ref.calendarSlug, ref.id)
  return event ? rpcToCalendarEvent(event) : null
}

/** Look an event up by UID across all calendars, e.g. from a deep link. */
export async function findEventByUid(
  uid: string,
  recurrenceId: string | null,
): Promise<CalendarEvent | null> {
  const event = await Caldir.findEvent(uid, recurrenceId)
  return event ? rpcToCalendarEvent(event) : null
}

export async function searchEvents({
  calendarSlugs,
  query,
}: SearchEventsParams): Promise<CalendarEvent[]> {
  return rpcToCalendarEvents(await Caldir.searchEvents(calendarSlugs, query))
}

/** Invitations awaiting a response on the given calendars. */
export async function listInvites({ calendarSlugs }: ListInvitesParams): Promise<CalendarEvent[]> {
  return rpcToCalendarEvents(await Caldir.listInvites(calendarSlugs))
}

/** Creates the event and returns it as stored. Recurring creates return only the master. */
export async function createEvent(input: CreateEventParams): Promise<CalendarEvent> {
  const completeInput: EventReplacement = {
    summary: input.summary,
    availability: input.availability ?? "busy",
    description: input.description ?? null,
    location: input.location ?? null,
    url: input.url ?? null,
    start: input.start,
    end: input.end,
    recurrence: input.recurrence ?? null,
    reminders: input.reminders ?? [],
    attendees: input.attendees ?? [],
    conference: input.conference ?? null,
    color: input.color ?? null,
  }
  const created = await Caldir.createEvent({
    calendarSlug: input.calendarSlug,
    ...eventInputToRpc(completeInput),
  })
  return rpcToCalendarEvent(created)
}

export function replaceEvent(input: ReplaceEventInput): Promise<void> {
  return Caldir.updateEvent({
    id: input.id,
    calendarSlug: input.calendarSlug,
    newCalendarSlug: input.newCalendarSlug,
    ...eventInputToRpc(input),
  })
}

export function deleteEvent(ref: EventRef): Promise<void> {
  return Caldir.deleteEvent(ref.calendarSlug, ref.id)
}

export function deleteRecurringSeries(calendarSlug: string, uid: string): Promise<void> {
  return Caldir.deleteRecurringSeries(calendarSlug, uid)
}

export async function splitRecurringSeriesAt(
  input: SplitRecurringSeriesInput,
): Promise<CalendarEvent> {
  const newMaster = await Caldir.splitRecurringSeriesAt({
    calendarSlug: input.calendarSlug,
    masterUid: input.masterUid,
    splitStart: toRpcEventTime(input.splitStart),
    splitEnd: toRpcEventTime(input.splitEnd),
    newRecurrence: input.newRecurrence ? recurrenceToRpc(input.newRecurrence) : null,
  })
  return rpcToCalendarEvent(newMaster)
}

export function respondToEvent(ref: EventRef, response: ResponseStatus): Promise<void> {
  return Caldir.rsvp(ref.calendarSlug, ref.id, response)
}

export const events = {
  list: listEvents,
  findByUid: findEventByUid,
  search: searchEvents,
  listInvites,
  create: createEvent,
  delete: deleteEvent,
  rsvp: respondToEvent,
} as const
