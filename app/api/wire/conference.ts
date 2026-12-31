import type { EventConference as RpcEventConference } from "rencal/native"

import type { EventConference } from "@/models/conference"

export const rpcToConference = (conference: RpcEventConference | null): EventConference | null => {
  if (!conference) return null

  const provider = conference.provider
  return conference.status === "requested"
    ? { status: "requested", provider }
    : { status: "live", provider, url: conference.url }
}

export const conferenceToRpc = (conference: EventConference | null): RpcEventConference | null => {
  if (!conference) return null

  const provider = conference.provider
  return conference.status === "requested"
    ? { status: "requested", provider }
    : { status: "live", provider, url: conference.url }
}
