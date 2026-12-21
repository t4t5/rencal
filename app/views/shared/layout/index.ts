/* Grid layout shared by the built-in views and the view SDK. */
import { DAY_MINUTES, epochDay } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"

import { assignAllDayLanes, clipSpanToRange } from "./all-day-lanes"
import { layoutTimedOverlaps } from "./timed-overlaps"

/** Anything covering whole days, inclusive. */
export interface DayRange {
  readonly firstDay: Temporal.PlainDate
  readonly lastDay: Temporal.PlainDate
}

/** An item in an all-day lane, in the columns of the days it was laid out in. */
export interface AllDayBar<T> {
  readonly item: T
  readonly column: number
  readonly span: number
  readonly lane: number
  readonly isStart: boolean
  readonly isEnd: boolean
}

export function layoutAllDay<T extends DayRange>(
  items: readonly T[],
  start: Temporal.PlainDate,
  dayCount: number,
): { bars: AllDayBar<T>[]; laneCount: number } {
  const first = epochDay(start)
  const last = first + dayCount - 1
  const spans = items.flatMap((item) => {
    const span = clipSpanToRange(epochDay(item.firstDay), epochDay(item.lastDay), first, last)
    return span ? [{ ...span, item, lane: 0 }] : []
  })
  const laneCount = assignAllDayLanes(spans, dayCount) + 1

  return {
    bars: spans.map(({ item, startCol, endCol, lane, isStart, isEnd }) => ({
      item,
      column: startCol - 1,
      span: endCol - startCol,
      lane,
      isStart,
      isEnd,
    })),
    laneCount,
  }
}

/** Anything placed by time. Events have all three fields. */
export interface TimedRange {
  readonly startMinutes: number
  readonly endMinutes: number
  /** The day whose midnight the minutes count from, when laid out on a later day. */
  readonly firstDay?: Temporal.PlainDate
}

export interface TimedBlock<T> {
  readonly item: T
  readonly top: number
  readonly height: number
  readonly left: number
  readonly width: number
  readonly coveredWidth: number
}

/**
 * Given the `date` being laid out, an item from an earlier `firstDay` shows its
 * part on that date from the top, so an event crossing midnight can be laid out
 * on each day it touches. An item crossing midnight is cut off at the bottom.
 */
export function layoutTimed<T extends TimedRange>(
  items: readonly T[],
  date?: Temporal.PlainDate,
): TimedBlock<T>[] {
  const day = date ? epochDay(date) : null
  const blocks = items.map((item) => {
    const offset = day !== null && item.firstDay ? (day - epochDay(item.firstDay)) * DAY_MINUTES : 0
    const start = Math.max(0, item.startMinutes - offset)
    const end = Math.min(DAY_MINUTES, item.endMinutes - offset)
    return {
      item,
      top: (start / DAY_MINUTES) * 100,
      height: ((end - start) / DAY_MINUTES) * 100,
      left: 0,
      width: 1,
      coveredWidth: 0,
    }
  })
  layoutTimedOverlaps(blocks)
  return blocks
}
