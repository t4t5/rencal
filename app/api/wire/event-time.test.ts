import { describe, expect, test as it } from "nsh/test"

import { fromRpcEventTime, toRpcEventTime } from "./event-time"

describe("RPC round-trip", () => {
  it("date", () => {
    const w = { kind: "date" as const, date: "2026-04-28" }
    expect(toRpcEventTime(fromRpcEventTime(w))).toEqual(w)
  })

  it("datetime_floating", () => {
    const w = { kind: "datetimeFloating" as const, wallclock: "2026-04-28T09:00:00" }
    expect(toRpcEventTime(fromRpcEventTime(w))).toEqual(w)
  })

  it("datetime_zoned preserves tzid", () => {
    const w = {
      kind: "datetimeZoned" as const,
      wallclock: "2026-04-28T09:00:00",
      tzid: "America/Los_Angeles",
    }
    expect(toRpcEventTime(fromRpcEventTime(w))).toEqual(w)
  })

  it("datetime_utc round-trips by instant", () => {
    const w = { kind: "datetimeUtc" as const, instant: "2026-04-28T10:00:00Z" }
    const round = toRpcEventTime(fromRpcEventTime(w))
    // The string form may differ ("Z" vs "+00:00"), so compare by parsed instant.
    expect(fromRpcEventTime(round)).toEqual(fromRpcEventTime(w))
  })
})
