import { expect, open, test } from "nsh/test"

// The day the mock calendar's "Drinks at The Albion" is on, so it's in the agenda too.
const desktop = {
  width: 1400,
  height: 860,
  platform: "linux",
  clock: { time: new Date(2026, 10, 6, 12) },
} as const

test("/ searches events, and choosing one opens it", async () => {
  const app = await open("../../App.tsx", desktop)
  await app.waitFor("id:agenda")
  await app.keyboard.press("/")
  await app.waitFor("id:search-events")
  await app.type("id:search-events", "albion")
  await app.waitUntil(() => app.count("text:Drinks at The Albion") > 1)
  await app.keyboard.press("enter")
  await app.waitUntil(() => app.value("id:event-summary") === "Drinks at The Albion")
  expect(app.shows("id:search-events")).toBe(false)
})

test("choosing an event months away loads its day and opens it", async () => {
  const app = await open("../../App.tsx", { ...desktop, clock: { time: new Date(2027, 5, 1, 12) } })
  await app.waitFor("id:agenda")
  await app.keyboard.press("/")
  await app.waitFor("id:search-events")
  await app.type("id:search-events", "albion")
  await app.waitFor("text:Drinks at The Albion")
  await app.keyboard.press("enter")
  await app.waitFor("id:event:Drinks at The Albion")
  await app.waitUntil(() => app.value("id:event-summary") === "Drinks at The Albion")
})

test("a query with no match says so", async () => {
  const app = await open("../../App.tsx", desktop)
  await app.waitFor("id:agenda")
  await app.keyboard.press("/")
  await app.waitFor("id:search-events")
  await app.type("id:search-events", "zzzzqq")
  await app.waitFor("No events found.")
})

test("the header's search button opens the palette", async () => {
  const app = await open("../../App.tsx", desktop)
  await app.waitFor("id:agenda")
  await app.press("label:Search")
  await app.waitFor("id:search-events")
})

test("search: stale results disappear on clear and stay gone when reopened", async () => {
  const app = await open("../../App.tsx", { ...desktop, clock: { time: new Date(2027, 5, 1, 12) } })
  await app.waitFor("id:agenda")
  await app.keyboard.press("/")
  await app.waitFor("id:search-events")
  await app.type("id:search-events", "albion")
  await app.waitFor("text:Drinks at The Albion")
  await app.clear("id:search-events")
  await app.waitUntil(() => app.count("text:Drinks at The Albion") === 0)
  await app.type("id:search-events", "albion")
  await app.waitFor("text:Drinks at The Albion")
  // Command clears a nonempty query on the first Escape.
  await app.keyboard.press("escape")
  expect(app.value("id:search-events")).toBe("")
  await app.keyboard.press("escape")
  await app.waitUntil(() => !app.shows("id:search-events"))
  await app.keyboard.press("/")
  await app.waitFor("id:search-events")
  expect(app.value("id:search-events")).toBe("")
  expect(app.shows("text:Drinks at The Albion")).toBe(false)
})

test("search: changing the query cancels the pending lookup", async () => {
  const queries: string[] = []
  const app = await open("../../App.tsx", {
    ...desktop,
    modules: {
      "rencal/native": {
        "Caldir.searchEvents": (_slugs: string[], query: string) => {
          queries.push(query)
          return []
        },
      },
    },
  })
  await app.waitFor("id:agenda")
  await app.keyboard.press("/")
  await app.waitFor("id:search-events")
  const clock = app.clock!
  clock.pause()
  await app.type("id:search-events", "al")
  await clock.runFor(100)
  await app.type("id:search-events", "bion")
  await clock.runFor(350)
  expect(queries).toEqual(["albion"])
})
