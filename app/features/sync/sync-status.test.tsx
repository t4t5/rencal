import { expect, open, test } from "nsh/test"

const OFFLINE = "text:No internet connection"
const size = { width: 1400, height: 860 }

test("sync status: macOS follows the system's network state", async () => {
  const app = await open("../../App.tsx", { ...size, platform: "macos" })
  await app.waitFor("label:Sync")
  await app.hover("label:Sync")
  await app.waitFor("text:Up-to-date")

  await app.setNetworkState({ kind: "none" })
  await app.waitFor(OFFLINE)

  await app.setNetworkState({ kind: "wifi" })
  await app.waitUntil(() => app.count(OFFLINE) === 0)
})

test("sync status: Linux asks the backend for a route", async () => {
  let asked = 0
  const app = await open("../../App.tsx", {
    ...size,
    platform: "linux",
    modules: {
      "rencal/native": {
        "Backend.isOnline": () => {
          asked += 1
          return false
        },
      },
    },
  })
  await app.waitFor("label:Sync")
  await app.hover("label:Sync")
  await app.waitFor(OFFLINE)
  expect(asked).toBeGreaterThan(0)
})
