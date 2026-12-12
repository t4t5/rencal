// @vitest-environment happy-dom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { api, type Calendar } from "@/lib/api"

import { CalendarsColumn } from "./CalendarsColumn"

const calendars = vi.hoisted((): Calendar[] => [])
const reloadCalendars = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock("@/contexts/CalendarStateContext", () => ({
  useCalendars: () => ({ calendars, reloadCalendars }),
}))
vi.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({ groups: {}, setGroups: vi.fn() }),
}))
vi.mock("@/hooks/useProviders", () => ({ useProviders: () => ({ providers: [] }) }))
vi.mock("@/hooks/useConnectProvider", () => ({
  useConnectProvider: () => ({ connectWithCredentials: vi.fn(), isConnecting: false }),
}))
vi.mock("@/lib/api", () => ({
  api: { calendars: { create: vi.fn(() => Promise.resolve()) } },
  getErrorMessage: (_error: unknown, fallback: string) => fallback,
}))

let root: Root

beforeEach(() => {
  calendars.length = 0
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

const button = (label: string) =>
  Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === label)!

it("creates a local calendar from the calendars page", async () => {
  await act(async () => root.render(<CalendarsColumn selectedGroup="default" />))
  await act(async () => button("New calendar").click())

  const input = document.querySelector<HTMLInputElement>("input[placeholder='Calendar name']")!
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
    setValue.call(input, "Work")
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
  await act(async () => button("Create calendar").click())

  expect(api.calendars.create).toHaveBeenCalledWith("Work", "#7986cb")
  expect(reloadCalendars).toHaveBeenCalled()
  expect(document.querySelector("input[placeholder='Calendar name']")).toBeNull()
})

it("separates calendars by account within the same provider", async () => {
  calendars.push(
    {
      slug: "personal-holidays",
      name: "Holidays in Poland",
      color: null,
      provider: "google",
      account: "me@example.com",
      email: "me@example.com",
      read_only: true,
    },
    {
      slug: "work-holidays",
      name: "Holidays in Poland",
      color: null,
      provider: "google",
      account: "work@company.com",
      email: "work@company.com",
      read_only: true,
    },
    {
      slug: "team-feed",
      name: "Team Feed",
      color: null,
      provider: "webcal",
      account: null,
      email: null,
      read_only: true,
    },
    {
      slug: "local-notes",
      name: "Local",
      color: null,
      provider: null,
      account: null,
      email: null,
      read_only: false,
    },
  )

  await act(async () => root.render(<CalendarsColumn selectedGroup="default" />))

  const text = document.body.textContent ?? ""
  expect(text).toContain("Google·me@example.com")
  expect(text).toContain("Google·work@company.com")
  expect(text).toContain("Webcal")
  expect(text).toContain("Local-only")
  expect(document.querySelectorAll("input, button[role='checkbox']").length).toBe(4)
})
