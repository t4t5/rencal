import { expect, open, test } from "nsh/test"

const desktop = { platform: "linux", width: 1400, height: 860 } as const
// The headless host has no caption buttons. Model the inset reported by Windows.
const bar = { height: 48, left: 0, right: 138 }
const windows = {
  platform: "windows",
  clock: { time: new Date(2026, 10, 6, 12) },
  reducedMotion: true,
  modules: { "nsh/desktop": { titleBar: bar } },
} as const

test("window: Windows toolbar actions stay clear of the caption buttons", async () => {
  const app = await open("../App.tsx", { ...windows, width: 1200, height: 800 })
  await app.waitFor("label:Search")
  for (const width of [1200, 768, 640, 300]) {
    await app.setViewport(width, 800)
    for (const selector of ["id:compose-event", "label:Search", "label:More actions"]) {
      const button = app.layout(selector)!
      expect(button.clipped).toBe(false)
      expect(button.height).toBe(34)
      expect(button.y + button.height / 2).toBe(bar.height / 2)
      expect(button.x + button.width).toBeLessThanOrEqual(width - bar.right)
      if (width === 1200) expect(button.x).toBeLessThan(800)
    }
  }

  await app.press("label:Search")
  await app.waitFor("id:search-events")
  expect(app.layout("id:search-events")!.y).toBeGreaterThanOrEqual(bar.height)
  await app.keyboard.press("escape")

  await app.press("id:compose-event")
  await app.waitFor("text:Meeting at 3pm")
  const input = app.layout("id:compose-input")!
  expect(input.x + input.width).toBeLessThanOrEqual(300 - bar.right)
})

test("window: Windows event sheet shares its top row with the caption buttons", async () => {
  const app = await open("../App.tsx", { ...windows, width: 350, height: 600 })
  await app.waitFor("text:Daily standup")
  await app.press("text:Daily standup >> nth=1")
  await app.waitFor("label:More options")
  const more = app.layout("label:More options")!
  const body = app.layout("id:event-sheet-scroll")!
  expect(more.clipped).toBe(false)
  expect(more.y + more.height).toBeLessThanOrEqual(bar.height)
  expect(more.x + more.width).toBeLessThan(350 - bar.right)
  expect(body.y).toBe(bar.height)
  expect(app.layout("id:event-summary")!.y).toBeGreaterThanOrEqual(bar.height)
  await app.wheel("id:event-sheet-scroll", { y: 200 })
  expect(app.layout("id:event-summary")!.y).toBeLessThan(bar.height)
  expect(app.layout("label:More options")!.y).toBe(more.y)
  await app.press("label:More options")
  await app.waitFor("text:Duplicate event")
  expect(app.shows("text:Delete event")).toBe(true)
})

test("window: Windows draft starts below the caption buttons without an event menu", async () => {
  const app = await open("../App.tsx", { ...windows, width: 300, height: 600 })
  await app.waitFor("id:agenda")
  await app.keyboard.press("a")
  await app.waitFor("id:event-summary")
  expect(app.shows("label:More options")).toBe(false)
  expect(app.layout("id:event-sheet-scroll")!.y).toBe(bar.height)
  expect(app.layout("id:event-summary")!.y).toBeGreaterThanOrEqual(bar.height)
})

test("window: Windows More menu opens the palette, shortcuts and Settings", async () => {
  const app = await open("../App.tsx", {
    platform: "windows",
    width: 1200,
    height: 800,
    reducedMotion: true,
  })
  await app.waitFor("label:More actions")
  expect(app.shows("label:Settings")).toBe(false)
  await app.press("label:More actions")
  await app.waitFor("text:Sync now")
  await app.press("text:Command palette")
  await app.waitFor("label:Search for a command to run")
  await app.keyboard.press("escape")

  await app.press("label:More actions")
  await app.press("text:Keyboard shortcuts")
  await app.waitFor("id:shortcut-date.today")
  await app.keyboard.press("escape")

  await app.setViewport(300, 800)
  await app.press("label:More actions")
  await app.press("text:Settings")
  await app.waitFor("text:Time format")
  expect(app.window("settings").state()?.focused).toBe(true)
})

test("window: Windows keeps sync errors visible until a successful sync", async () => {
  let failing = true
  const app = await open("../App.tsx", {
    platform: "windows",
    width: 1200,
    height: 800,
    modules: {
      "rencal/native": {
        "Caldir.listCalendars": () => [{ slug: "home", name: "Home", provider: "google" }],
        "Caldir.listEvents": () => [],
        "Caldir.listInvites": () => [],
        "Caldir.syncPreview": () => ({
          previews: [],
          failures: failing ? [{ calendarSlug: "home", error: { message: "Offline" } }] : [],
        }),
      },
    },
  })
  await app.waitFor("label:Sync")
  const more = app.layout("label:More actions")!
  failing = false
  await app.press("label:More actions")
  await app.press("text:Sync now")
  await app.waitUntil(() => !app.shows("label:Sync"))
  expect(app.layout("label:More actions")!.x).toBe(more.x)
})

test("window: Windows release hides in the tray and reopens the same window", async () => {
  const app = await open("../App.tsx", {
    ...windows,
    width: 1200,
    height: 800,
    modules: {
      ...windows.modules,
      nsh: { appInfo: { development: false } },
      "rencal/native": { "Backend.needsNativeDecorations": true },
    },
  })
  await app.waitFor("label:More actions")
  await app.press("label:More actions")
  await app.press("text:Settings")
  await app.waitFor("text:Time format")
  const win = app.window("main")
  await win.pressClose()
  await app.waitUntil(() => app.window("settings").state() === null)
  expect(app.quit()).toBe(false)
  expect(win.state()?.visible).toBe(false)
  await app.reopen()
  expect(win.state()?.visible).toBe(true)
  expect(win.state()?.focused).toBe(true)
})

test("window: Windows demo quits on close", async () => {
  const app = await open("../App.tsx", { ...windows, width: 1200, height: 800 })
  await app.waitFor("id:agenda")
  await app.window("main").pressClose()
  expect(app.quit()).toBe(true)
})

test("runtime: reopening brings back a window hidden on close", async () => {
  const app = await open("../App.tsx", {
    ...desktop,
    modules: {
      nsh: { appInfo: { development: false } },
      "rencal/native": { "Backend.needsNativeDecorations": false },
    },
  })
  await app.waitFor("id:agenda")
  const win = app.window("main")
  await win.pressClose()
  expect(win.state()?.visible).toBe(false)
  await app.reopen()
  expect(win.state()?.visible).toBe(true)
  expect(win.state()?.focused).toBe(true)
})

test("runtime: links reach the calendar at launch and while open", async () => {
  const app = await open("../App.tsx", {
    ...desktop,
    urlScheme: "rencal://event?uid=missing-test-event",
  })
  await app.waitFor("Event not found")
  await app.openWithUrl("rencal://plugin/install?repo=alice/rencal-test-plugin")
  await app.waitFor("RENCAL-TEST-PLUGIN")
})

test("runtime: calendar files reach the backend once as decoded paths", async () => {
  const files: string[] = []
  const app = await open("../App.tsx", {
    ...desktop,
    urlScheme: "file:///tmp/First%20meeting.ics",
    modules: {
      "rencal/native": {
        "Backend.openLaunchArgs": (paths: string[]) => {
          files.push(...paths)
        },
      },
    },
  })
  await app.waitFor("id:agenda")
  await app.openWithUrl("file:///tmp/Second.ics")
  await app.waitUntil(() => files.length >= 2)
  expect(files).toEqual(["/tmp/First meeting.ics", "/tmp/Second.ics"])
})
