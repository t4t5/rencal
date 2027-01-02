import { expect, open, test } from "nsh/test"
import { Caldir } from "rencal/native"

const desktop = { width: 1400, height: 860, platform: "linux" } as const

// A fixed busy day: event-flows.test.tsx edits the same calendar around the real date.
const opened = async () => {
  const app = await open("../../App.tsx", {
    ...desktop,
    clock: { time: new Date(2026, 10, 6, 10) },
  })
  await app.waitFor("id:agenda")
  return app
}

const shownMonth = (texts: string[]) => texts.find((text) => /^[a-z]+ \d{4}$/i.test(text))

test("the agenda opens with today at the top", async () => {
  const app = await open("../../App.tsx", {
    ...desktop,
    clock: { time: new Date(2026, 10, 6, 10) },
  })
  await app.waitFor("id:agenda-day-2026-11-06 >> text:TODAY")
  await app.waitUntil(() => {
    const agenda = app.layout("id:agenda")
    const today = app.layout("id:agenda-day-2026-11-06")
    return !!agenda && !!today && Math.abs(today.y - agenda.y) < 2
  })
})

test("runtime: a failed first load offers a retry that restores the agenda", async () => {
  let fail = true
  const app = await open("../../App.tsx", {
    ...desktop,
    modules: {
      "rencal/native": {
        "Caldir.listEvents": (calendarSlugs: string[], start: string, end: string) => {
          if (fail) throw new Error("Temporary read failure")
          return Caldir.listEvents(calendarSlugs, start, end)
        },
      },
    },
  })
  await app.waitFor("text:RETRY LOADING EVENTS")
  fail = false
  await app.press("text:RETRY LOADING EVENTS")
  await app.waitFor("id:agenda")
})

type App = Awaited<ReturnType<typeof opened>>

/** A wheel step moves the list in one frame. A drag renders every ten points. */
async function scrollUntil(app: App, distance: number, done: () => boolean) {
  for (let i = 0; i < 80 && !done(); i++) {
    await app.wheel("id:agenda", { y: distance })
  }
  expect(done()).toBe(true)
}

test("scrolling on moves the active date past the first range", async () => {
  const app = await opened()
  // The first range ends three months on: this month's name comes round in a year.
  const start = shownMonth(app.texts())
  const seen = new Set([start])
  await scrollUntil(app, 2500, () => {
    seen.add(shownMonth(app.texts()))
    return seen.size >= 6
  })
})

test("scrolling back loads what comes before", async () => {
  const app = await opened()
  const seen = new Set([shownMonth(app.texts())])
  await scrollUntil(app, -2500, () => {
    seen.add(shownMonth(app.texts()))
    return seen.size >= 2
  })
})

test("tab steps through events and enter opens the selected one", async () => {
  const app = await opened()
  await app.keyboard.press("tab")
  await app.keyboard.press("tab")
  await app.keyboard.press("enter")
  await app.waitFor("Add timezone")
})

// Only `--target linux` gives the trigger the focus back; headless this checks the keys.
test("tab goes to an event after a menu gives its trigger the focus back", async () => {
  const app = await opened()
  await app.press("text:MONTH")
  await app.press("text:Week")
  await app.waitUntil(() => app.count("text:Week") === 0)
  await app.keyboard.press("tab")
  await app.keyboard.press("enter")
  await app.waitFor("Add timezone")
})

test("backspace asks to delete the selected event, and enter confirms", async () => {
  const app = await opened()
  // Step to an event of our own: others can't be deleted.
  for (let i = 0; i < 10 && app.count("text:/^Delete( recurring)? event$/i") === 0; i++) {
    await app.keyboard.press("tab")
    await app.keyboard.press("backspace")
    await app.wait(100)
  }
  await app.waitFor("text:/^Delete( recurring)? event$/i")
  await app.wait(300)
  await app.keyboard.press("enter")
  await app.waitUntil(() => app.count("text:/^Delete( recurring)? event$/i") === 0)
  // Enter went to the dialog, not to the selected row behind it.
  expect(app.count("Add timezone")).toBe(0)
})

/** Opens one of our own events: only those have More options before the title. */
async function openOwnEvent(app: App) {
  for (let i = 0; i < 10; i++) {
    await app.keyboard.press("tab")
    await app.keyboard.press("enter")
    await app.waitFor("Add timezone")
    if (app.count("label:More options") > 0) break
    await app.keyboard.press("escape")
    await app.waitUntil(() => app.count("Add timezone") === 0)
  }
  await app.waitFor("label:More options")
}

/** Types into the field with `id`, checks it took the text, and takes it back out. */
async function expectTyping(app: App, id: string) {
  const before = app.value(`id:${id}`) ?? ""
  await app.keyboard.press("x")
  await app.waitUntil(() => app.value(`id:${id}`) === `${before}x`)
  await app.keyboard.press("backspace")
  await app.waitUntil(() => app.value(`id:${id}`) === before)
}

// Headless Tab follows the tree, not GTK's order, so only `--target linux`
// shows these keys moving between fields; headless they check the bindings.
test("the first Tab after opening an event focuses its title", async () => {
  const app = await opened()
  await openOwnEvent(app)
  await app.keyboard.press("tab")
  await expectTyping(app, "event-summary")
})

test("tab and shift+tab wrap round an open event", async () => {
  const app = await opened()
  await openOwnEvent(app)
  await app.keyboard.press("tab")
  // Title, back to More options, back round to the notes.
  await app.keyboard.press("shift+tab")
  await app.keyboard.press("shift+tab")
  await expectTyping(app, "event-notes")
  // On from the notes, round to More options.
  await app.keyboard.press("tab")
  await app.keyboard.press("enter")
  await app.waitFor("Duplicate event")
})

test("the day rolls over at midnight", async () => {
  const beforeMidnight = new Date(2026, 10, 6, 23, 59, 30)
  const app = await open("../../App.tsx", { ...desktop, clock: { time: beforeMidnight } })
  await app.waitFor("id:agenda-day-2026-11-06 >> text:TODAY")
  await app.clock!.fastForward(60_000)
  await app.waitFor("id:agenda-day-2026-11-07 >> text:TODAY")
  expect(app.shows("id:agenda-day-2026-11-06 >> text:TODAY")).toBe(false)
})

test("the join button shows around the meeting and opens it without opening the event", async () => {
  const app = await open("../../App.tsx", {
    ...desktop,
    clock: { time: new Date(2026, 10, 6, 8, 30) },
  })
  await app.waitFor("id:agenda")
  await app.waitFor("Daily standup")
  expect(app.count("text:JOIN")).toBe(0)
  await app.clock?.fastForward(60 * 60_000)
  await app.waitFor("text:JOIN")
  await app.press("text:JOIN")
  await app.wait(50)
  expect(app.openedUrls().length).toBe(1)
  expect(app.shows("Add timezone")).toBe(false)
})

test("the first draft clears the sticky agenda heading", async () => {
  const app = await open("../../App.tsx", {
    ...desktop,
    clock: { time: new Date(2026, 10, 6, 10) },
    modules: {
      "rencal/native": {
        "Caldir.listEvents": async (slugs: string[], start: string, end: string) =>
          (await Caldir.listEvents(slugs, start, end)).filter(
            (event) => !Object.values(event.start).some((value) => value.startsWith("2026-11-07")),
          ),
      },
    },
  })
  await app.waitFor("id:agenda")
  await app.keyboard.press("right")
  await app.waitFor("text:No events")
  await app.wait(600)
  await app.keyboard.press("a")
  await app.waitFor("id:agenda-draft")
  const draft = app.layout("id:agenda-draft")
  const agenda = app.layout("id:agenda")
  if (!draft || !agenda) throw new Error("Missing agenda or draft")
  expect(draft.y - agenda.y).toBe(32)
})

// The open compose card leaves the agenda no height, where NSH doesn't keep its place.
test("the agenda keeps its place when an earlier event goes while composing", async () => {
  const at = (time: string) =>
    ({ kind: "datetimeZoned", wallclock: `2026-12-08T${time}:00`, tzid: "UTC" }) as const
  const earlier = await Caldir.createEvent({
    calendarSlug: "personal",
    availability: "busy",
    summary: "Agenda earlier",
    start: at("15:00"),
    end: at("16:00"),
    reminders: [],
    attendees: [],
  })
  // A manual clock's waits take no real time, so wait for the reload itself.
  let reloaded = false
  const app = await open("../../App.tsx", {
    ...desktop,
    clock: { time: new Date(2026, 11, 9, 10) },
    modules: {
      "rencal/native": {
        "Caldir.listEvents": async (slugs: string[], start: string, end: string) => {
          const events = await Caldir.listEvents(slugs, start, end)
          reloaded = !events.some((event) => event.id === earlier.id)
          return events
        },
      },
    },
  })
  const tomorrow = () => app.layout("id:agenda-day-2026-12-10")?.y
  await app.waitFor("id:agenda-day-2026-12-10")
  await app.wait(600)
  const before = tomorrow()

  await app.press("id:compose-event")
  await app.waitFor("text:Meeting at 3pm")
  await app.type("id:compose-input", "lunch")
  await app.waitUntil(() => app.layout("id:agenda") === null)
  await Caldir.deleteEvent(earlier.calendarSlug, earlier.id)
  await app.waitUntil(() => reloaded)
  await app.wait(100)
  await app.keyboard.press("escape")
  await app.keyboard.press("escape")
  await app.waitFor("id:agenda-day-2026-12-10")
  await app.wait(600)
  expect(app.count("text:Agenda earlier")).toBe(0)
  expect(tomorrow()).toBe(before)
})
