import { describe, expect, test as it } from "nsh/test"

import { isWithinJoinWindow } from "./join-window"

describe("isWithinJoinWindow", () => {
  const minute = 60_000
  const dateInfo = { startMs: 100 * minute, endMs: 130 * minute }

  it("opens ten minutes before the start and stays open until the end", () => {
    const opensAt = dateInfo.startMs - 10 * minute

    expect(isWithinJoinWindow(dateInfo, opensAt - 1)).toBe(false)
    expect(isWithinJoinWindow(dateInfo, opensAt)).toBe(true)
    expect(isWithinJoinWindow(dateInfo, dateInfo.startMs)).toBe(true)
    expect(isWithinJoinWindow(dateInfo, dateInfo.endMs - 1)).toBe(true)
    expect(isWithinJoinWindow(dateInfo, dateInfo.endMs)).toBe(false)
  })
})
