// The views installed plugins contribute (`external-views-changed` follows edits).
import { platform, signal } from "nsh"

import { api, type ExternalView } from "@/api"
import { logger } from "@/platform/logger"

// Only the Linux and macOS hosts register rencal.plugin-view.
export const supportsPluginViews = platform.os === "linux" || platform.os === "macos"

const list = signal<ExternalView[]>([])

export const pluginViews = () => list()

// A switch destroys the plugin's engine. Keep its small, opt-in draft in
// renCal until the view disappears or the process exits.
const sessions = new Map<string, string>()

export const pluginSession = (id: string) => sessions.get(id) ?? null

export function savePluginSession(id: string, value: string | null) {
  if (value === null) sessions.delete(id)
  else if (typeof value === "string" && value.length <= 65536) sessions.set(id, value)
}

function setViews(views: ExternalView[]) {
  for (const id of sessions.keys()) {
    if (!views.some((view) => view.id === id && view.bundle)) sessions.delete(id)
  }
  list.set(views)
}

export async function startPluginViews() {
  api.notifications.listen("external-views-changed", (snapshot) => setViews(snapshot.views))
  try {
    setViews((await api.views.listExternal()).views)
  } catch (error) {
    logger.error("Failed to load plugin views", error)
  }
}
