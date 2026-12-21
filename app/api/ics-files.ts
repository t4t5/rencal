import {
  Caldir,
  type IcsImportDestination,
  type IcsImportResult as RpcIcsImportResult,
  type IcsImportTarget,
  type IcsPreview as RpcIcsPreview,
  type IcsSourceCalendar as RpcIcsSourceCalendar,
} from "rencal/native"

import { rpcToCalendarEvent } from "@/api/wire/cal-events"
import { fromRpcEventTime } from "@/api/wire/event-time"
import type { CalendarEvent } from "@/models/cal-events"
import type { EventTime } from "@/models/event-time"

export type { IcsImportDestination, IcsImportTarget }

/** A calendar found in an .ics file; its index is an import target's `source`. */
export type IcsSourceCalendar = Omit<RpcIcsSourceCalendar, "firstStart" | "lastStart"> & {
  firstStart: EventTime
  lastStart: EventTime
}

export type IcsPreview = Omit<RpcIcsPreview, "calendars" | "event"> & {
  calendars: IcsSourceCalendar[]
  /** The file's only event (a series counts as one), e.g. an invite. */
  event: CalendarEvent | null
}

export type IcsImportResult = Omit<RpcIcsImportResult, "event"> & {
  /** Set when exactly one event was imported. */
  event: CalendarEvent | null
}

/** What an .ics file holds. Nothing is written. */
export async function previewIcsFile(path: string): Promise<IcsPreview> {
  const preview = await Caldir.previewIcs(path)
  return {
    ...preview,
    calendars: preview.calendars.map((calendar) => ({
      ...calendar,
      firstStart: fromRpcEventTime(calendar.firstStart),
      lastStart: fromRpcEventTime(calendar.lastStart),
    })),
    event: preview.event ? rpcToCalendarEvent(preview.event) : null,
  }
}

/** Copy the chosen calendars of an .ics file; events already there are skipped. */
export async function importIcsFile(
  path: string,
  targets: IcsImportTarget[],
): Promise<IcsImportResult> {
  const result = await Caldir.importIcs(path, targets)
  return { ...result, event: result.event ? rpcToCalendarEvent(result.event) : null }
}

export const icsFiles = {
  preview: previewIcsFile,
  import: importIcsFile,
} as const
