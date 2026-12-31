import { describe, expect, test as it } from "nsh/test"

import type { EventConference } from "@/models/conference"

import { conferenceToRpc, rpcToConference } from "./conference"

describe("conference RPC conversion", () => {
  const conferences: EventConference[] = [
    { status: "requested", provider: "google" },
    { status: "live", provider: "proton", url: "https://meet.proton.me/example" },
  ]
  for (const conference of conferences) {
    it(`round-trips ${conference.status} conferences`, () => {
      expect(rpcToConference(conferenceToRpc(conference))).toEqual(conference)
    })
  }
})
