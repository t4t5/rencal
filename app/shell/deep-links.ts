// `rencal://event/...` links, queued by the backend until they're taken here.
import { jumpToEvent } from "@/features/agenda/agenda-state"

import { api, getErrorMessage } from "@/api"
import { takePendingEventLinks } from "@/api/internal"
import type { CalendarEvent } from "@/models/cal-events"
import { logger } from "@/platform/logger"
import { toast } from "@/platform/toast"

function showError(error: unknown) {
  logger.error("Failed to open event deep link:", error)
  toast.error("Couldn’t open event", {
    description: getErrorMessage(error, "Failed to load the linked event"),
  })
}

async function drain() {
  let eventToOpen: CalendarEvent | undefined
  for (const link of await takePendingEventLinks()) {
    try {
      const event = await api.events.findByUid(link.uid, link.recurrenceId ?? null)
      if (event) eventToOpen = event
      else toast.error("Event not found", { description: "No matching local event." })
    } catch (error) {
      showError(error)
    }
  }
  if (eventToOpen) await jumpToEvent(eventToOpen)
}

export function startDeepLinks() {
  const drainSafely = () => void drain().catch(showError)
  api.notifications.listen("event-deep-link-available", drainSafely)
  drainSafely()
}
