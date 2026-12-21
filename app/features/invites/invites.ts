// Invitations waiting for an answer, and whether their popover is open.
import { signal, untracked } from "nsh"

import { CommandError } from "@/features/shortcuts/commands"
import { requestSync } from "@/features/sync/sync"

import { api } from "@/api"
import { eventKey, type CalendarEvent, type ResponseStatus } from "@/models/cal-events"
import { dateInViewerZone } from "@/models/event-time"
import { Temporal } from "@/platform/temporal"
import { currentDay } from "@/stores/clock"

const pendingInvites = signal<CalendarEvent[]>([])
const popoverOpen = signal(false)

export const invitesOpen = () => popoverOpen()
export const setInvitesOpen = (open: boolean) => popoverOpen.set(open)

export async function loadInvites(slugs: string[]) {
  try {
    pendingInvites.set(await api.events.listInvites({ calendarSlugs: slugs }))
  } catch (error) {
    console.error(error)
  }
}

export async function respondToInvite(invite: CalendarEvent, response: ResponseStatus) {
  pendingInvites.update((list) => list.filter((i) => eventKey(i) !== eventKey(invite)))
  try {
    await api.events.rsvp(invite, response)
    void requestSync()
  } catch (error) {
    console.error("RSVP failed:", error)
  }
}

/** Keeps today's invitations until local midnight, even after they've ended. */
export const upcomingInvites = () =>
  pendingInvites().filter(
    (invite) => Temporal.PlainDate.compare(dateInViewerZone(invite.start), currentDay()) >= 0,
  )

/** `invites.toggle`: there's nothing to open without invitations. */
export function toggleInvites() {
  if (untracked(upcomingInvites).length === 0) throw new CommandError("There are no invitations")
  popoverOpen.update((open) => !open)
}
