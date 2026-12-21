import { expect, open, test } from "nsh/test"

// A click on a field must focus it and, on a combobox, open its list, with the
// first click and anywhere in the field. On macOS the event popover is a panel
// of its own, and NSH 0.10.1 missed presses on native text fields there: the
// first click went nowhere and no click opened a list. The headless engine
// routes neither, so these check only on the real host (`just test-native`)
// and pass at once headless.
//
// Nothing here saves: what's typed is taken back, and no choice is made.

const openApp = () => open("../../App.tsx", { width: 1400, height: 900, platform: "macos" })

type App = Awaited<ReturnType<typeof openApp>>
type Spot = "start" | "middle" | "end"

/** A test of the real host's own input, opening the app for `body` there. */
function native(name: string, body: (app: App) => Promise<void>) {
  test(`native: ${name}`, async () => {
    const app = await openApp()
    if (headless(app)) return
    await body(app)
  })
}

/** `workCounts` is the headless engine's alone: a real host's agent rejects it. */
function headless(app: App) {
  try {
    app.workCounts()
    return true
  } catch {
    return false
  }
}

const REMINDERS = "text:Reminders"
const PARTICIPANT = "text:Add participant"
/** A row of the reminders list. */
const REMINDER_ROW = "text:10 minutes"

/** Opens a recurring event's popover: one shows in every month. */
async function openPopover(app: App) {
  await app.waitFor("text:Call grandma >> nth=0")
  await app.press("text:Call grandma >> nth=0")
  await app.waitFor("label:More options")
  // Let the panel's pop-in finish, as a user's click would.
  await app.wait(600)
}

async function openDraft(app: App) {
  await app.waitFor("id:compose-event")
  await app.keyboard.press("c")
  await app.waitFor("text:Meeting at 3pm")
  for (const key of "lunch") await app.keyboard.press(key)
  await app.waitFor(REMINDERS)
  await app.wait(600)
}

/** Clicks `selector` once, at `spot` of its box: its placeholder is at the start. */
async function clickAt(app: App, selector: string, spot: Spot) {
  const box = app.layout(selector)
  if (!box) throw new Error(`${selector} isn't laid out`)
  const x = { start: 12, middle: box.width / 2, end: box.width - 8 }[spot]
  await app.press(selector, { position: { x, y: box.height / 2 } })
}

/** Whether a key typed now reaches `selector`; takes it back. */
async function typesInto(app: App, selector: string) {
  const before = app.value(selector) ?? ""
  await app.keyboard.press("z")
  const reached = await app
    .waitUntil(() => app.value(selector) === `${before}z`, { timeout: 1000 })
    .then(
      () => true,
      () => false,
    )
  if (reached) await app.keyboard.press("backspace")
  return reached
}

async function leave(app: App) {
  for (let i = 0; i < 3; i++) await app.keyboard.press("escape")
}

for (const spot of ["start", "middle", "end"] as const) {
  native(`one click on the popover's reminders opens the list (${spot})`, async (app) => {
    await openPopover(app)
    await clickAt(app, REMINDERS, spot)
    await app.waitFor(REMINDER_ROW, { timeout: 1500 })
    expect(await typesInto(app, REMINDERS)).toBe(true)
    await leave(app)
  })
}

// A plain field hears no presses, so `press` can't aim at it: a drag that
// doesn't move is a click on its middle, past its placeholder.
native("one click focuses the popover's participant field", async (app) => {
  await openPopover(app)
  await app.drag(PARTICIPANT, { x: 0, y: 0 })
  expect(await typesInto(app, PARTICIPANT)).toBe(true)
  await leave(app)
})

native("clicks on the popover's reminders open and close the list", async (app) => {
  await openPopover(app)
  await clickAt(app, REMINDERS, "end")
  await app.waitFor(REMINDER_ROW, { timeout: 1500 })
  await clickAt(app, REMINDERS, "end")
  await app.waitUntil(() => app.count(REMINDER_ROW) === 0, { timeout: 1500 })
  await clickAt(app, REMINDERS, "end")
  await app.waitFor(REMINDER_ROW, { timeout: 1500 })
  await leave(app)
})

native("one click on the draft card's reminders opens the list", async (app) => {
  await openDraft(app)
  await clickAt(app, REMINDERS, "end")
  await app.waitFor(REMINDER_ROW, { timeout: 1500 })
  expect(await typesInto(app, REMINDERS)).toBe(true)
  await leave(app)
})

// On macOS the panel focuses "More options" as it opens from the keyboard, and
// its own Tab from there left the popover for the agenda, which scrolled to it.
native("tab from an event opened by key goes from More options to the title", async (app) => {
  await app.waitFor("id:agenda")
  await app.keyboard.press("tab")
  await app.keyboard.press("enter")
  await app.waitFor("label:More options")
  await app.wait(600)
  const agenda = app.texts().join("|")
  await app.keyboard.press("tab")
  expect(await typesInto(app, "id:event-summary")).toBe(true)
  expect(app.texts().join("|")).toBe(agenda)
  await app.keyboard.press("shift+tab")
  await app.keyboard.press("enter")
  await app.waitFor("text:Duplicate event", { timeout: 1500 })
  await leave(app)
})
