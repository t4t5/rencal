import { expect, open, type OpenOptions, test } from "nsh/test"

// Settings is a window of its own, which only desktops have.
const desktop = { width: 1200, height: 800, platform: "macos" } as const

const openSettings = async (modules?: OpenOptions["modules"]) => {
  const app = await open("../../App.tsx", { ...desktop, modules })
  await app.waitFor("label:Settings")
  await app.press("label:Settings")
  await app.waitFor("text:Time format")
  return app
}

test("settings: opens in a window of its own, moves between pages, closes with Escape", async () => {
  const app = await openSettings()
  expect(app.window("settings").state()?.focused).toBe(true)

  for (const [page, shows] of [
    ["Accounts", "Connect new account"],
    ["Calendars", "Groups"],
    ["Reminders", "Enable notifications"],
    ["Themes", "Theme mode"],
    ["Shortcuts", "Display month view"],
    ["Plugins", "Installed only"],
    ["Agents", "Skills"],
  ] as const) {
    await app.press(`text:${page}`)
    await app.waitUntil(() =>
      app.texts().some((text) => text.toLowerCase() === shows.toLowerCase()),
    )
  }

  await app.keyboard.press("escape")
  await app.waitUntil(() => app.window("settings").state() === null)
  expect(app.window("main").state()).not.toBe(null)
})

test("settings: reopening after closing the window gives it focus", async () => {
  const app = await openSettings()
  await app.window("settings").pressClose()
  await app.waitUntil(() => app.window("settings").state() === null)

  await app.press("label:Settings")
  await app.waitFor("text:Time format")
  expect(app.window("settings").state()?.focused).toBe(true)
})

test("settings: closing the main window quits the app, Settings and all", async () => {
  const app = await openSettings()
  await app.window("main").pressClose()
  expect(app.quit()).toBe(true)
})

// Escape in a dialog of Settings closes the dialog on the desktops, but the
// headless driver hands Escape to the window's `closeOnEscape` first.
test("settings: closing a dialog in Settings leaves Settings open", async () => {
  const app = await openSettings()
  await app.press("text:Calendars")
  await app.press("text:ADD CALENDAR")
  await app.press("text:New calendar")
  await app.waitFor("text:CREATE CALENDAR")

  await app.press("label:Close")
  await app.waitUntil(() => app.count("text:CREATE CALENDAR") === 0)
  expect(app.window("settings").state()).not.toBe(null)
  expect(app.shows("text:GROUPS")).toBe(true)
})

test("settings: calendars with the same name stay separate by account", async () => {
  let enabled: string[] | undefined
  const app = await openSettings({
    "rencal/native": {
      "Caldir.listCalendars": () => [
        { slug: "home", name: "Holidays", provider: "google", account: "Me@example.com" },
        { slug: "work", name: "Holidays", provider: "google", account: "work@example.com" },
        { slug: "notes", name: "Notes", provider: null },
        { slug: "family", name: "Family", provider: "google", account: "Me@example.com" },
        { slug: "feed", name: "Team feed", provider: "webcal", account: null },
      ],
      "Caldir.listEvents": () => [],
      "Caldir.listInvites": () => [],
      "Caldir.listProviders": () => [],
      "Config.setGroups": (groups: Record<string, string[]>) => {
        enabled = groups.default
      },
    },
  })
  await app.press("text:Calendars")
  await app.waitFor("text:LOCAL-ONLY")
  const texts = app.texts()
  expect(texts.slice(texts.indexOf("GOOGLE"), texts.indexOf("ADD CALENDAR"))).toEqual([
    "GOOGLE",
    "· Me@example.com",
    "Holidays",
    "Family",
    "GOOGLE",
    "· work@example.com",
    "Holidays",
    "WEBCAL",
    "Team feed",
    "LOCAL-ONLY",
    "Notes",
  ])

  await app.press("text:Holidays >> nth=1")
  await app.waitUntil(() => enabled !== undefined)
  expect(enabled).toEqual(["home", "notes", "family", "feed"])
})

test("themes: picking one switches the app live", async () => {
  const app = await openSettings()
  await app.press("text:Themes")
  // A new config syncs with the system, which would put Nord in the slot not showing.
  await app.press("text:Single theme")
  await app.waitFor("label:Nord")

  await app.press("label:Nord")
  await app.waitUntil(() => app.spanStyle("text:Theme mode").color === "#eceff4ff")

  await app.press("label:Ren")
  await app.waitUntil(() => app.spanStyle("text:Theme mode").color === "#ffffffff")
})

test("themes: syncing follows the system's appearance, off Omarchy", async () => {
  const app = await openSettings()
  await app.press("text:Themes")
  await app.waitFor("text:Theme mode")
  await app.press("text:Single theme")
  await app.waitFor("label:Nord")
  await app.press("text:Sync with system")

  // Omarchy's palette replaces the pair on a desktop that has it.
  await app.waitUntil(
    () => app.shows("text:Choosing for") || app.shows("text:renCal follows your Omarchy theme."),
  )
  if (app.shows("text:renCal follows your Omarchy theme.")) {
    await app.press("text:Single theme")
    await app.waitFor("label:Nord")
    return
  }

  await app.setColorScheme("light")
  await app.waitUntil(() => app.spanStyle("text:Theme mode").color === "#131313ff")
  await app.setColorScheme("dark")
  await app.waitUntil(() => app.spanStyle("text:Theme mode").color === "#ffffffff")

  await app.press("text:Single theme")
  await app.waitFor("label:Nord")
})

test("settings: the sidebar and Plugins page share one catalog across tab changes", async () => {
  let catalogs = 0
  const app = await open("../../App.tsx", {
    ...desktop,
    modules: {
      "rencal/native": {
        "Plugins.catalog": () => {
          catalogs++
          return { plugins: [] }
        },
        "Plugins.list": () => ({
          plugins: [
            { id: "test.view", name: "Test view", contributions: ["view"], updateVersion: "2" },
          ],
          errors: [],
        }),
      },
    },
  })
  await app.waitFor("label:Settings")
  await app.press("label:Settings")
  await app.waitFor("label:1 plugin update available")
  await app.press("text:Plugins")
  await app.waitFor("text:Update available")
  await app.press("text:General")
  await app.waitFor("text:Time format")
  await app.press("text:Plugins")
  await app.waitFor("text:Update available")
  expect(catalogs).toBe(1)
})
