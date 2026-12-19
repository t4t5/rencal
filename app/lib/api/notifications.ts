import { Backend, type AppEvent } from "rencal/native"

type AppEventName = AppEvent["name"]
type AppEventPayload<N extends AppEventName> =
  Extract<AppEvent, { name: N }> extends { payload: infer P } ? P : null

export type NotificationSubscription = { ready: Promise<void>; unlisten: () => void }

type Listener = (payload: unknown) => void

// One subscription to the backend, fanned out here: frontend broadcasts reach
// the same listeners.
const listeners = new Map<AppEventName, Set<Listener>>()
let subscribed = false

function dispatch(name: AppEventName, payload: unknown) {
  for (const listener of listeners.get(name) ?? []) listener(payload)
}

function deliver(event: AppEvent) {
  dispatch(event.name, "payload" in event ? event.payload : null)
}

export function listenNotification<N extends AppEventName>(
  name: N,
  handler: (payload: AppEventPayload<N>) => void,
): NotificationSubscription {
  if (!subscribed) {
    subscribed = true
    void Backend.onEvent(deliver)
  }
  const listener = handler as Listener
  const group = listeners.get(name) ?? new Set<Listener>()
  listeners.set(name, group.add(listener))
  return { ready: Promise.resolve(), unlisten: () => void group.delete(listener) }
}

/** A notification click asked for the main window. */
export function listenFocusWindow(handler: () => void): NotificationSubscription {
  return listenNotification("focus-window", handler)
}

type FrontendEvent = Extract<AppEvent, { name: "theme-changed" | "rencal-config-changed" }>
type EmitArgs<E = FrontendEvent> = E extends { name: infer N; payload: infer P }
  ? [name: N, payload: P]
  : E extends { name: infer N }
    ? [name: N, payload?: null]
    : never

// Frontend broadcasts are a host mechanism and are intentionally absent from
// the public client. A union of tuples preserves name/payload correlation.
export function emitAppEvent(...[name, payload]: EmitArgs): Promise<void> {
  dispatch(name, payload ?? null)
  return Promise.resolve()
}

export const notifications = { listen: listenNotification } as const
