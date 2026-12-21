import { expect, open, test } from "nsh/test"

const desktop = { platform: "linux", width: 1400, height: 860 } as const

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
