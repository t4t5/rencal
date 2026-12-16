import { describe, expect, it } from "@/lib/testing/vitest"

import { pluginSession, savePluginSession } from "./plugin-views"

describe("plugin view sessions", () => {
  it("keeps a small draft per view, rejects oversized writes and clears on request", () => {
    savePluginSession("example/one", "draft")
    savePluginSession("example/one", "x".repeat(65537))
    expect(pluginSession("example/one")).toBe("draft")
    expect(pluginSession("example/two")).toBeNull()
    savePluginSession("example/one", null)
    expect(pluginSession("example/one")).toBeNull()
  })
})
