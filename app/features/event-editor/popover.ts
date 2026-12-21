/*
 * Where the event popovers open from. NSH has no `getBoundingClientRect`: a view
 * hands over its `ViewRef` when pressed, and `measure()` says where it is in the
 * window. In a view or row:
 *
 *   let block: ViewRef | undefined
 *   <View ref={block} onPress={(press) => pressEvent(event(), block, press)} />
 *
 * `pressEvent` toggles the event's popover, as the old click handler did. For a
 * new-event popover (a double click, drag to create), anchor it first:
 *
 *   await anchorPopover(cellRef, press)
 *   openDraftPopover(draft)              // features/compose/draft.ts
 *
 * Opened with no anchor (a key, a command), a popover opens in the window's center.
 */
import { type Bounds, type PressEvent, signal, untracked, type ViewRef, windowSize } from "nsh"

import type { Rect } from "@/features/event-drag/day-hits"

import { eventKey, type CalendarEvent } from "@/models/cal-events"

import { activeEvent, setActiveEventKey } from "./editor-state"
import { EVENT_POPOVER_GAP, EVENT_POPOVER_WIDTH, fitPopoverAnchor } from "./event-anchor"

// A press outside closes the popover on the way down, before the press reaches
// the block it landed on: on the same event that press must not open it again.
const DISMISS_WINDOW_MS = 500

const anchor = signal<Bounds | null>(null)
let dismissed: { key: string; at: number } | null = null

function fallbackAnchor(): Bounds {
  const { width, height } = windowSize()
  return {
    origin: { x: (width - EVENT_POPOVER_WIDTH) / 2 - EVENT_POPOVER_GAP, y: height / 2 },
    size: { width: 0, height: 0 },
  }
}

/** What the open popover is placed against, in the window's coordinates. */
export const popoverAnchor = () => anchor() ?? fallbackAnchor()

/** Places the next popover against `ref`, near the press on anchors wider than it. */
export async function anchorPopover(ref: ViewRef | undefined, press?: PressEvent) {
  const measured = await ref?.measure()
  if (!measured) {
    anchor.set(press ? pointAnchor(press) : null)
    return
  }
  anchor.set(
    fitPopoverAnchor(
      { origin: measured.pagePosition, size: measured.bounds.size },
      { pointerX: press?.pagePosition.x, viewportWidth: untracked(windowSize).width },
    ),
  )
}

/** Places the next popover against a window rect, where no view stands for it (a drag's end). */
export function anchorPopoverAt(bounds: Bounds) {
  anchor.set(fitPopoverAnchor(bounds, { viewportWidth: untracked(windowSize).width }))
}

const pointAnchor = (press: PressEvent): Bounds => ({
  origin: press.pagePosition,
  size: { width: 0, height: 0 },
})

/** Keep keyboard drafts vertically centered, beside the selected day when it fits. */
export function anchorDayPopover(area: Rect | null) {
  if (!area) {
    anchor.set(null)
    return
  }
  const { width, height } = untracked(windowSize)
  const fitted = fitPopoverAnchor(
    { origin: { x: area.x, y: height / 2 }, size: { width: area.width, height: 0 } },
    { viewportWidth: width },
  )
  // A collapsed anchor means neither side fits, as in single-day view.
  anchor.set(fitted.size.width ? fitted : null)
}

// Whether the keyboard focus is in what floats over the calendar (`Overlays`):
// a popover, a dialog, as its `onFocusIn` / `onFocusOut` report it.
const overlaysFocus = signal(false)
export const overlaysFocused = () => overlaysFocus()
export const setOverlaysFocused = (focused: boolean) => overlaysFocus.set(focused)

/** Called when a press outside closed the popover of `key`. */
export function noteDismissed(key: string) {
  dismissed = { key, at: Date.now() }
}

/** Opens the event's popover at `ref`, or closes it if it's the one open. */
export const pressEvent = (event: CalendarEvent, ref: ViewRef | undefined, press?: PressEvent) =>
  togglePopover(eventKey(event), () => anchorPopover(ref, press))

/** `pressEvent` for an event drawn where no view of this engine stands for it (a view plugin's). */
export const pressEventAt = (key: string, bounds: Bounds) =>
  togglePopover(key, () => anchorPopoverAt(bounds))

async function togglePopover(key: string, anchorIt: () => Promise<void> | void) {
  if (dismissed?.key === key && Date.now() - dismissed.at < DISMISS_WINDOW_MS) return
  const current = untracked(activeEvent)
  if (current && eventKey(current) === key) {
    setActiveEventKey(null)
    return
  }
  await anchorIt()
  setActiveEventKey(key)
}
