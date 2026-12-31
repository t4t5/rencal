import type { RpcEventTime } from "rencal/native"

import type { EventTime } from "@/models/event-time/types"
import { Temporal } from "@/platform/temporal"

export function fromRpcEventTime(w: RpcEventTime): EventTime {
  switch (w.kind) {
    case "date":
      return { kind: "date", value: Temporal.PlainDate.from(w.date) }
    case "datetimeUtc":
      return { kind: "datetime_utc", value: Temporal.Instant.from(w.instant) }
    case "datetimeFloating":
      return { kind: "datetime_floating", value: Temporal.PlainDateTime.from(w.wallclock) }
    case "datetimeZoned":
      return {
        kind: "datetime_zoned",
        value: Temporal.PlainDateTime.from(w.wallclock).toZonedDateTime(w.tzid),
      }
  }
}

export function toRpcEventTime(et: EventTime): RpcEventTime {
  switch (et.kind) {
    case "date":
      return { kind: "date", date: et.value.toString() }
    case "datetime_utc":
      return { kind: "datetimeUtc", instant: et.value.toString() }
    case "datetime_floating":
      return { kind: "datetimeFloating", wallclock: et.value.toString({ smallestUnit: "second" }) }
    case "datetime_zoned":
      return {
        kind: "datetimeZoned",
        wallclock: et.value.toPlainDateTime().toString({ smallestUnit: "second" }),
        tzid: et.value.timeZoneId,
      }
  }
}
