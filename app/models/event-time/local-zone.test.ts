import { afterEach, describe, expect, test as it } from "nsh/test"

import { getViewerTzid, isViewerZone, setViewerTzid } from "./local-zone"

describe("isViewerZone", () => {
  const original = getViewerTzid()
  afterEach(() => setViewerTzid(original))

  it("counts every name for UTC as the viewer's zone, as macOS calls it GMT", () => {
    setViewerTzid("GMT")
    expect(isViewerZone("UTC")).toBe(true)
    expect(isViewerZone("Etc/UTC")).toBe(true)
    expect(isViewerZone("Europe/London")).toBe(false)
  })

  it("compares other zones by name", () => {
    setViewerTzid("Europe/Stockholm")
    expect(isViewerZone("Europe/Stockholm")).toBe(true)
    expect(isViewerZone("UTC")).toBe(false)
  })
})
