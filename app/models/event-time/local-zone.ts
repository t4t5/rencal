import { nativeZones } from "@/platform/native-zones"
import { Temporal } from "@/platform/temporal"

/**
 * The viewer's IANA timezone, for example "Europe/Stockholm". Seeded from Intl
 * once (construction is comparatively expensive), then kept current by the
 * Rust-side timezone watcher via setViewerTzid — the engine's own Intl zone is
 * fixed at process start, so it cannot be re-read after an OS timezone change.
 */
let cachedViewerTzid: string | undefined

const subscribers = new Set<() => void>()

export function getViewerTzid(): string {
  if (cachedViewerTzid === undefined) {
    cachedViewerTzid = nativeZones().systemZone()
  }
  return cachedViewerTzid
}

// The tz database's names for UTC. macOS reports a UTC system zone as "GMT",
// Linux as "Etc/UTC", and calendar files say "UTC": the same zone throughout.
const UTC_NAMES = new Set([
  "UTC",
  "Etc/UTC",
  "UCT",
  "Etc/UCT",
  "Universal",
  "Etc/Universal",
  "Zulu",
  "Etc/Zulu",
  "GMT",
  "Etc/GMT",
  "GMT0",
  "Etc/GMT0",
  "GMT+0",
  "Etc/GMT+0",
  "GMT-0",
  "Etc/GMT-0",
  "Greenwich",
  "Etc/Greenwich",
])

const sameZone = (a: string, b: string) => a === b || (UTC_NAMES.has(a) && UTC_NAMES.has(b))

/** Whether `tzid` names the viewer's zone, counting every name for UTC as one. */
export function isViewerZone(tzid: string): boolean {
  return sameZone(tzid, getViewerTzid())
}

/**
 * Update the viewer's zone after an OS timezone change (wired to the
 * system-tz-changed event in main.tsx) and notify subscribers.
 */
export function setViewerTzid(tzid: string): void {
  if (tzid === getViewerTzid()) return
  try {
    Temporal.Now.zonedDateTimeISO(tzid)
  } catch {
    console.warn(`Ignoring unknown IANA timezone "${tzid}"`)
    return
  }
  cachedViewerTzid = tzid
  for (const notify of subscribers) notify()
}

/** Subscribe to viewer-zone changes. Returns an unsubscribe function. */
export function subscribeViewerTzid(onChange: () => void): () => void {
  subscribers.add(onChange)
  return () => {
    subscribers.delete(onChange)
  }
}
