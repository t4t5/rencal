import {
  cleanup,
  computed,
  effect,
  type JSX,
  keymap,
  Overlay,
  Scroll,
  signal,
  untracked,
  windowSize,
} from "nsh"

import { POPUP_SURFACE } from "@/components/ui/popover"

import { stepPopupFocus } from "@/lib/api/internal"
import { type CalendarEvent, eventKey } from "@/lib/cal-events"
import { EVENT_POPOVER_GAP, EVENT_POPOVER_PADDING, EVENT_POPOVER_WIDTH } from "@/lib/event-anchor"
import { inspectable } from "@/lib/inspect"
import { cn, isMacOS } from "@/lib/utils"

import { annotating } from "@/stores/annotate"
import { calendarCovered } from "@/stores/commands"
import { activeEvent, setActiveEventKey } from "@/stores/events"
import { noteDismissed, overlaysFocused, popoverAnchor } from "@/stores/popover"
import { requestSave } from "@/stores/recurrence"
import { createOverlayPop } from "@/themes/motion"

import { EditEvent } from "./EditEvent"
import { PopupStops, STOP_PLACE, type Stop } from "./popup-stops"

/**
 * The box of both event popovers. They open at a place, not at a trigger, which
 * is `Overlay`'s `Bounds` anchor; `nsh/base`'s `Popover` needs a trigger element.
 */
export function EventPopup(props: {
  /** Its name and file, for annotate mode. */
  name: string
  source: string
  onDismiss: (reason: "pressOutside" | "cancel") => void
  children?: JSX.Element
}) {
  const pop = createOverlayPop()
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
  // NSH on macOS moves the popover to a panel of its own as it shows, and a field
  // that had the focus already reports losing it but not getting it back: there
  // the title takes it once the panel is up, elsewhere with `autoFocus`.
  const placed = signal(false)
  let entered = false
  let gone = false
  cleanup(() => {
    gone = true
  })
  effect(() => {
    const title = stops().find((entry) => entry.place === STOP_PLACE.title)
    if (!isMacOS || entered || !placed() || !title) return
    entered = true
    requestAnimationFrame(() => {
      if (!gone) title.stop.focus()
    })
  })
  // The title has the focus from the start, and a field keeps the first Escape to
  // let go of it: closing must still take one press.
  effect(() => {
    if (focused() !== STOP_PLACE.title || calendarCovered() || annotating()) return
    cleanup(keymap.bind("escape", () => props.onDismiss("cancel"), { when: "always" }))
  })
  // On macOS AppKit steps through the stops of the popover's panel and wraps. Bound
  // for as long as it's open: rebinding as the focus moves would drop quick presses.
  // NSH's Tab still runs, for a dialog opened from the popover; with no title to
  // take the focus, it would move the calendar's instead.
  const hasTitle = computed(() => stops().some((entry) => entry.place === STOP_PLACE.title))
  effect(() => {
    if (!isMacOS || calendarCovered()) return
    cleanup(
      keymap.bind(
        { tab: () => stepPopupFocus(false), "shift+tab": () => stepPopupFocus(true) },
        { when: "always", repeat: true, passThrough: hasTitle() },
      ),
    )
  })
  // GTK's Tab order doesn't put the popover after the calendar's focus, reaches
  // "More options" before the title, and leaves the popover at either end: Tab
  // from outside goes to the title, Shift+Tab to the end, and both wrap round.
  effect(() => {
    const list = [...stops()].sort((a, b) => a.place - b.place)
    const first = list[0]
    const last = list[list.length - 1]
    if (!first || !last || calendarCovered()) return
    if (!overlaysFocused()) {
      const entry = list.find((entry) => entry.place === STOP_PLACE.title) ?? first
      cleanup(
        keymap.bind(
          { tab: () => entry.stop.focus(), "shift+tab": () => last.stop.focus() },
          { when: "notEditing" },
        ),
      )
      return
    }
    if (isMacOS) return
    const at = focused()
    const keys: Record<string, () => void> = {}
    if (at === first.place) keys["shift+tab"] = () => last.stop.focus()
    if (at === last.place) keys.tab = () => first.stop.focus()
    if (Object.keys(keys).length) cleanup(keymap.bind(keys, { when: "always" }))
  })
  return (
    <Overlay
      ref={inspectable(props.name, props.source, { floating: true })}
      anchor={popoverAnchor()}
      placement="right"
      align="center"
      offset={EVENT_POPOVER_GAP}
      margin={EVENT_POPOVER_PADDING}
      onPosition={(position) => {
        pop.onPosition(position)
        placed.set(true)
      }}
      class={cn(POPUP_SURFACE, pop.origin(), "overflow-hidden shadow-2xl")}
      style={{ width: EVENT_POPOVER_WIDTH, maxHeight: windowSize().height * 0.8, ...pop.style }}
      // Annotate mode's layer is above it: its presses and Escape aren't leaving.
      onPressOutside={() => !annotating() && props.onDismiss("pressOutside")}
      onCancel={() => !annotating() && props.onDismiss("cancel")}
    >
      <Scroll class="min-h-0 shrink" scrollbar={false}>
        <PopupStops.Provider value={registry}>{props.children}</PopupStops.Provider>
      </Scroll>
    </Overlay>
  )
}

export function PopoverEditEvent() {
  const shown = () => {
    const event = activeEvent()
    return event ? [event] : []
  }
  return (
    <Each of={shown()} key={eventKey}>
      {(event) => <EditPopup event={event} />}
    </Each>
  )
}

function EditPopup(props: { event: () => CalendarEvent }) {
  return (
    <EventPopup
      name="Event popover"
      source="components/event-parts/PopoverEditEvent.tsx"
      onDismiss={(reason) => {
        if (reason === "pressOutside") noteDismissed(eventKey(props.event()))
        setActiveEventKey(null)
      }}
    >
      <EditEvent autoFocusSummary={!isMacOS} event={props.event()} onRequestSave={requestSave} />
    </EventPopup>
  )
}
