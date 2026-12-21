import { cleanup, context, effect, signal, untracked } from "nsh"

/** What Tab can put the focus on: an input's or a view's ref. */
export type Stop = { focus(): void }

/**
 * Where an event popover's Tab order starts and wraps: its stops at either end
 * say where they are in that order and when they have the focus.
 */
export type PopupStops = {
  add(place: number, stop: Stop): () => void
  setFocused(place: number, focused: boolean): void
}

export const PopupStops = context<PopupStops | null>(null)

/** Places in Tab order, top to bottom: the sidebar's compose field, then an event form's. */
export const STOP_PLACE = { compose: -1, menu: 0, title: 1, notes: 2 } as const

/** The stops a `PopupStops.Provider` gathers, and which of them has the focus. */
export function createPopupStops() {
  const stops = signal<{ place: number; stop: Stop }[]>([])
  const focused = signal<number | null>(null)
  const registry: PopupStops = {
    add: (place, stop) => {
      untracked(() => stops.update((list) => [...list, { place, stop }]))
      return () =>
        untracked(() => {
          stops.update((list) => list.filter((entry) => entry.stop !== stop))
          if (focused() === place) focused.set(null)
        })
    },
    setFocused: (place, on) =>
      untracked(() => {
        if (on) focused.set(place)
        else if (focused() === place) focused.set(null)
      }),
  }
  return {
    registry,
    /** In Tab order. */
    stops: () => [...stops()].sort((a, b) => a.place - b.place),
    focused: () => focused(),
  }
}

/** Makes a field a stop of the popover it's in; outside one, it does nothing. */
export function popupStop(place: number) {
  const stops = PopupStops()
  const ref = signal<Stop | null>(null)
  effect(() => {
    const stop = ref()
    if (stops && stop) cleanup(stops.add(place, stop))
  })
  return {
    ref: (stop: Stop) => ref.set(stop),
    onFocus: () => stops?.setFocused(place, true),
    onBlur: () => stops?.setFocused(place, false),
  }
}
