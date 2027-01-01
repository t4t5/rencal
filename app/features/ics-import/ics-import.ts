/*
 * What wants importing: files opened with renCal, queued by the backend, and
 * files dropped on the window or picked, queued here. One dialog at a time.
 */
import { platform, signal } from "nsh"

import { jumpToEvent } from "@/features/agenda/agenda-state"

import { api, getErrorMessage, type IcsImportResult } from "@/api"
import { pickPath, takePendingIcsFile } from "@/api/internal"
import { toast } from "@/platform/toast"

const current = signal<string | null>(null)
const queued: string[] = []

export const importingPath = () => current()

// Several file-open notifications can arrive before the first read returns.
// Only take another file after the previous read has set the dialog's path.
let pending = Promise.resolve()
function next() {
  pending = pending.then(showNext)
}

async function showNext() {
  if (current() !== null) return
  try {
    const path = queued.shift() ?? (await takePendingIcsFile())
    if (path) current.set(path)
  } catch (error) {
    console.error("Failed to open .ics file:", error)
    toast.error("Couldn’t open file", {
      description: getErrorMessage(error, "Failed to read the opened file"),
    })
  }
}

export function closeImport() {
  current.set(null)
  next()
}

export function onImported(result: IcsImportResult) {
  if (result.event) void jumpToEvent(result.event)
}

export function startIcsImport() {
  api.notifications.listen("ics-file-available", next)
  next()
}

export const icsPaths = (uris: readonly string[], os = platform.os) =>
  uris.flatMap((uri) => {
    if (!uri.startsWith("file:") || !/\.(ics|ical|ifb|icalendar)$/i.test(uri)) return []
    const path = decodeURIComponent(new URL(uri).pathname)
    // Explorer gives us file:///C:/..., whose pathname starts with /C:/.
    return [os === "windows" ? path.replace(/^\/([a-z]:\/)/i, "$1") : path]
  })

/** `onFileDrop` of the window. */
export function dropFiles(event: { uris: string[] }) {
  queued.push(...icsPaths(event.uris))
  next()
}

/** Asks for a file with the system's dialog. */
export async function pickIcsFile() {
  const path = await pickPath(false, "Import .ics file", ["ics"])
  if (!path) return
  queued.push(path)
  next()
}
