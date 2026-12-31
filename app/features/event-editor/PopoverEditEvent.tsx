import {
  type Bounds,
  cleanup,
  effect,
  type JSX,
  keymap,
  Overlay,
  Scroll,
  signal,
  type ViewRef,
  windowSize,
} from "nsh"

import { annotating } from "@/dev/annotate/annotate"
import { inspectable } from "@/dev/annotate/inspect"
import { calendarCovered } from "@/features/shortcuts/command-dispatch"

import { cn } from "@/ui/cn"
import { mainDialogOpen } from "@/ui/open-dialogs"
import { popupSurface } from "@/ui/popover"
import { createOverlayPop } from "@/ui/theme/motion"

import { type CalendarEvent, eventKey } from "@/models/cal-events"
import { isMacOS } from "@/platform/os"

import { EditEvent } from "./EditEvent"
import { activeEvent, setActiveEventKey } from "./editor-state"
import { EVENT_POPOVER_GAP, EVENT_POPOVER_PADDING, EVENT_POPOVER_WIDTH } from "./event-anchor"
import { noteDismissed, overlaysFocused, popoverAnchor } from "./popover"
import { createPopupStops, PopupStops, STOP_PLACE } from "./popup-stops"
import { requestSave } from "./recurrence"

/**
 * The box of both event popovers. They open at a place, not at a trigger, which
 * is `Overlay`'s `Bounds` anchor; `nsh/base`'s `Popover` needs a trigger element.
 */
export function EventPopup(props: {
  /** Its name and file, for annotate mode. */
  name: string
  source: string
  /** Put the focus on the title as it opens (a new event's); else Tab gets there first. */
  focusTitle?: boolean
  /** What it opens against; `popoverAnchor()` unless given. */
  anchor?: ViewRef | Bounds
  onDismiss: (reason: "pressOutside" | "cancel") => void
  children?: JSX.Element
}) {
  // Presses and Escape reach the popover through a dialog. Dismissing it
  // here would save the edit before the dialog can delete the event.
  const canDismiss = () => !annotating() && !mainDialogOpen()
  // Works around NSH: an anchored overlay is a native popup, which covers even
  // the window's dialogs. Without an anchor it's drawn in the window, under
  // them, so the popover is pinned there while one is open.
  const bounds = signal<Bounds | null>(null)
  const pinned = () => (mainDialogOpen() ? bounds() : null)
  const pinnedStyle = () => {
    const at = pinned()
    return at ? { left: at.origin.x, top: at.origin.y } : {}
  }
  const pop = createOverlayPop()
  const { registry, stops, focused } = createPopupStops()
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
    if (!props.focusTitle || !isMacOS || entered || !placed() || !title) return
    entered = true
    requestAnimationFrame(() => {
      if (!gone) title.stop.focus()
    })
  })
  // A focused title keeps the first Escape to let go of it: closing must still
  // take one press.
  effect(() => {
    if (focused() !== STOP_PLACE.title || calendarCovered() || annotating()) return
    cleanup(keymap.bind("escape", () => props.onDismiss("cancel"), { when: "always" }))
  })
  // The desktop's Tab order doesn't put the popover after the calendar's focus
  // (GTK's also reaches "More options" before the title), and leaves the popover
  // at either end: Tab from outside goes to the title, Shift+Tab to the end, and
  // both wrap round. On macOS the panel also puts "More options" after the title
  // and Tab there leaves it for the calendar, so it steps between the two here.
  effect(() => {
    const list = stops()
    const first = list[0]
    const last = list[list.length - 1]
    if (!first || !last || calendarCovered()) return
    const title = list.find((entry) => entry.place === STOP_PLACE.title)
    const menu = list.find((entry) => entry.place === STOP_PLACE.menu)
    if (!overlaysFocused()) {
      const entry = title ?? first
      cleanup(
        keymap.bind(
          { tab: () => entry.stop.focus(), "shift+tab": () => last.stop.focus() },
          { when: "notEditing" },
        ),
      )
      return
    }
    const at = focused()
    const keys: Record<string, () => void> = {}
    if (at === first.place) keys["shift+tab"] = () => last.stop.focus()
    if (at === last.place) keys.tab = () => first.stop.focus()
    if (menu && title && at === menu.place) keys.tab = () => title.stop.focus()
    if (menu && title && at === title.place) keys["shift+tab"] = () => menu.stop.focus()
    if (Object.keys(keys).length) cleanup(keymap.bind(keys, { when: "always" }))
  })
  return (
    <Overlay
      ref={inspectable(props.name, props.source, { floating: true })}
      testID="event-popover"
      anchor={pinned() ? null : (props.anchor ?? popoverAnchor())}
      placement="right"
      align="center"
      offset={EVENT_POPOVER_GAP}
      margin={EVENT_POPOVER_PADDING}
      onPosition={(position) => {
        pop.onPosition(position)
        bounds.set(position.bounds)
        placed.set(true)
      }}
      class={cn(popupSurface("shadow-2xl"), pop.origin(), "overflow-hidden")}
      style={{
        width: EVENT_POPOVER_WIDTH,
        maxHeight: windowSize().height * 0.8,
        ...pinnedStyle(),
        ...pop.style,
      }}
      onPressOutside={() => canDismiss() && props.onDismiss("pressOutside")}
      onCancel={() => canDismiss() && props.onDismiss("cancel")}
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
      source="features/event-editor/PopoverEditEvent.tsx"
      onDismiss={(reason) => {
        if (reason === "pressOutside") noteDismissed(eventKey(props.event()))
        setActiveEventKey(null)
      }}
    >
      <EditEvent event={props.event()} onRequestSave={requestSave} />
    </EventPopup>
  )
}
