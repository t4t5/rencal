import { expect, open, type OpenOptions, test } from "nsh/test"
import { Caldir, type CreateEventInput } from "rencal/native"

// Keep the default one-hour draft on one day so it has a single date picker.
const openApp = (modules?: OpenOptions["modules"]) =>
  open("../../App.tsx", {
    width: 1400,
    height: 900,
    platform: "macos",
    clock: { time: new Date(2026, 10, 6, 10) },
    modules,
  })

type App = Awaited<ReturnType<typeof openApp>>

async function compose(app: App, text: string) {
  await app.waitFor("id:compose-event")
  await app.keyboard.press("c")
  await app.waitFor("text:Meeting at 3pm")
  for (const key of text) await app.keyboard.press(key)
}

async function leave(app: App) {
  await app.keyboard.press("escape")
  await app.keyboard.press("escape")
}

// The first letter shows the field's outline and clear button: the keys after it
// must still reach the field.
test("compose: typing after C goes on past the first letter", async () => {
  const app = await openApp()
  await compose(app, "lunch")
  expect(app.value("id:compose-input")).toBe("lunch")
  await leave(app)
})

// Reads the app's mock caldir: the event it makes is gone at its end.
test("compose: submitting immediately uses the date and time just typed", async () => {
  let saved: CreateEventInput | undefined
  const created: { slug: string; id: string }[] = []
  const app = await openApp({
    "rencal/native": {
      "Caldir.createEvent": async (input: CreateEventInput) => {
        saved = input
        const event = await Caldir.createEvent(input)
        created.push({ slug: input.calendarSlug, id: event.id })
        return event
      },
    },
  })
  await compose(app, "lunch")
  await app.type("id:compose-input", " tomorrow at 1pm")
  await app.submit("id:compose-input")
  await app.waitFor("id:compose-event")
  await app.waitUntil(() => created.length > 0)
  for (const { slug, id } of created) await Caldir.deleteEvent(slug, id)
  expect(saved).toMatchObject({
    summary: "lunch",
    start: { kind: "datetimeZoned", wallclock: "2026-11-07T13:00:00" },
    end: { kind: "datetimeZoned", wallclock: "2026-11-07T14:00:00" },
  })
})

// The first character enables the link's open button: the keys after it must
// still reach the field.
test("compose: typing a link goes on past the first character", async () => {
  const app = await openApp()
  await compose(app, "lunch")
  await app.waitFor("id:event-url")
  await app.type("id:event-url", "h")
  for (const key of "ttp") await app.keyboard.press(key)
  expect(app.value("id:event-url")).toBe("http")
  await leave(app)
})

test("compose: clearing and retyping during collapse keeps the new card open", async () => {
  const app = await openApp()
  const saved = "id:event:Team lunch"
  await app.waitFor(saved)
  await compose(app, "a")
  await app.waitFor("id:event-summary")
  expect(app.viewStyle(saved)?.opacity).toBe(0.5)
  await app.keyboard.press("escape")
  expect(app.viewStyle(saved)?.opacity).toBe(1)
  await app.keyboard.press("b")
  await app.wait(300)
  expect(app.value("id:event-summary")).toBe("b")
  expect(app.layout("id:event-summary")?.clipped).toBe(false)
  await leave(app)
  await app.waitFor("id:compose-event")
  await app.waitUntil(() => !app.shows("id:event-summary"))
})

test("compose: in a narrow window the expanded field stays inside the toolbar", async () => {
  const app = await open("../../App.tsx", {
    width: 400,
    height: 800,
    platform: "linux",
    reducedMotion: true,
  })
  await app.waitFor("id:compose-event")
  const left = app.layout("id:compose-event")?.x
  await app.press("id:compose-event")
  await app.waitFor("text:Meeting at 3pm")
  expect(app.layout("id:compose-input")?.x).toBe(left)
  await app.keyboard.press("a")
  await app.waitFor("id:event-summary")
  await leave(app)
  await app.waitFor("id:compose-event")
  expect(app.shows("id:event-summary")).toBe(false)
})

test("compose: Tab moves between the field and the draft card's title", async () => {
  const app = await openApp()
  await compose(app, "lunch")
  await app.waitFor("id:event-summary")
  // The typed text is parsed into the title a moment after the last key.
  await app.wait(500)
  await app.keyboard.press("tab")
  await app.keyboard.press("x")
  await app.waitUntil(() => app.value("id:event-summary") === "lunchx")
  expect(app.value("id:compose-input")).toBe("lunch")
  await app.keyboard.press("shift+tab")
  await app.keyboard.press("y")
  expect(app.value("id:compose-input")).toBe("lunchy")
  await app.keyboard.press("escape")
  await leave(app)
})

// Compose, title, location, start and end times, date, timezone, All-day, Repeat,
// participant, link, reminders, calendar, Busy and notes. Local calendars have no
// Google Meet or event color control.
const draftStops = 15

// Past the fields there are controls (the date, the selects): Tab is the app's
// "next event" key once one has the focus, unless the open card keeps it off.
test("compose: Tab goes down the whole card and round to the field", async () => {
  const app = await openApp()
  await compose(app, "lunch")
  await app.waitFor("id:event-summary")
  await app.wait(500)
  for (let i = 0; i < draftStops; i++) await app.keyboard.press("tab")
  await app.keyboard.press("y")
  expect(app.value("id:compose-input")).toBe("lunchy")
  await leave(app)
})

test("compose: Shift+Tab goes up from the field through the card and round", async () => {
  const app = await openApp()
  await compose(app, "lunch")
  await app.waitFor("id:event-summary")
  await app.wait(500)
  // The notes first, then up the card the way Tab came down, to the title and back.
  for (let i = 0; i < draftStops; i++) await app.keyboard.press("shift+tab")
  await app.keyboard.press("y")
  expect(app.value("id:compose-input")).toBe("lunchy")
  await leave(app)
})
