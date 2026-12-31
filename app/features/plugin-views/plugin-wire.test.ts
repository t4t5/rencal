import { describe, expect, test as it } from "nsh/test"

import {
  MAX_PLUGIN_HOLD_DAYS,
  parsePluginCopyText,
  parsePluginDate,
  parsePluginHoldRange,
  parsePluginOpenEvent,
  parsePluginSessionValue,
} from "./plugin-wire"

describe("plugin request validation", () => {
  it("preserves plain text and rejects empty, oversized or malformed copy requests", () => {
    expect(parsePluginCopyText({ text: "Monday\nTuesday" })).toBe("Monday\nTuesday")
    for (const text of [null, 123, " ", "a".repeat(65537)]) {
      expect(() => parsePluginCopyText({ text })).toThrow()
    }
  })

  it("parses valid dates and rejects malformed or extreme ones", () => {
    expect(parsePluginDate("2026-11-02").toString()).toBe("2026-11-02")
    expect(() => parsePluginDate(123)).toThrow()
    expect(() => parsePluginDate("not-a-date")).toThrow()
    expect(() => parsePluginDate("+020000-01-01")).toThrow()
  })

  it("bounds holdRange to a sane, non-inverted span", () => {
    const valid = parsePluginHoldRange({ start: "2026-01-01", end: "2027-01-01" })
    expect(valid?.start.toString()).toBe("2026-01-01")
    expect(valid?.end.toString()).toBe("2027-01-01")

    expect(parsePluginHoldRange({ start: "2026-01-01", end: "2026-01-01" })).toBeNull()
    expect(() => parsePluginHoldRange({ start: "2026-02-01", end: "2026-01-01" })).toThrow()
    expect(() =>
      parsePluginHoldRange({
        start: "2026-01-01",
        end: parsePluginDate("2026-01-01")
          .add({ days: MAX_PLUGIN_HOLD_DAYS + 1 })
          .toString(),
      }),
    ).toThrow()
    expect(() => parsePluginHoldRange(null)).toThrow()
  })

  it("validates openEvent keys and finite non-negative bounds", () => {
    expect(
      parsePluginOpenEvent({
        key: "work::abc",
        bounds: { x: 10, y: 20, width: 100, height: 30 },
      }),
    ).toEqual({
      key: "work::abc",
      bounds: { x: 10, y: 20, width: 100, height: 30 },
    })

    expect(() =>
      parsePluginOpenEvent({ key: "", bounds: { x: 0, y: 0, width: 0, height: 0 } }),
    ).toThrow()
    expect(() =>
      parsePluginOpenEvent({
        key: "work::abc",
        bounds: { x: Number.NaN, y: 0, width: 1, height: 1 },
      }),
    ).toThrow()
    expect(() =>
      parsePluginOpenEvent({ key: "work::abc", bounds: { x: 0, y: 0, width: -1, height: 1 } }),
    ).toThrow()
  })

  it("validates session values", () => {
    expect(parsePluginSessionValue({ value: null })).toBeNull()
    expect(parsePluginSessionValue({ value: "draft" })).toBe("draft")
    expect(() => parsePluginSessionValue({ value: 42 })).toThrow()
    expect(() => parsePluginSessionValue(null)).toThrow()
  })
})
