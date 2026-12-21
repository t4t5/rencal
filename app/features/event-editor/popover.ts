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
 * A new event from a key (`anchorDraftPopover`) opens beside its draft's block,
 * as an event's popover does: every block calls `placesDraftPopover`.
 *
 * Opened with no anchor (a command), a popover opens in the window's center.
 */
import {
  type Bounds,
  effect,
  type PressEvent,
  signal,
  untracked,
  type ViewRef,
  windowSize,
} from "nsh"

import { isDraftEvent } from "@/features/compose/draft-to-event"
import type { Rect } from "@/features/event-drag/day-hits"

import { eventKey, type CalendarEvent } from "@/models/cal-events"

import { activeEvent, setActiveEventKey } from "./editor-state"
import { EVENT_POPOVER_GAP, EVENT_POPOVER_WIDTH, fitPopoverAnchor } from "./event-anchor"

// A press outside closes the popover on the way down, before the press reaches
// the block it landed on: on the same event that press must not open it again.
const DISMISS_WINDOW_MS = 500
// How long a draft's popover waits for a view to draw the draft's block.
const DRAFT_BLOCK_WAIT_MS = 150

const anchor = signal<Bounds | null>(null)
let dismissed: { key: string; at: number } | null = null

// A draft opened by key waits, hidden, for its block: opening first would jump.
const waitingForDraft = signal(false)
let draftArea: Rect | null = null
let draftPointerX: number | undefined
let wait = 0

function place(bounds: Bounds | null) {
  wait++
  waitingForDraft.set(false)
  anchor.set(bounds)
}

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
    place(press ? pointAnchor(press) : null)
    return
  }
  place(
    fitPopoverAnchor(
      { origin: measured.pagePosition, size: measured.bounds.size },
      { pointerX: press?.pagePosition.x, viewportWidth: untracked(windowSize).width },
    ),
  )
}

/** Places the next popover against a window rect, where no view stands for it (a drag's end). */
export function anchorPopoverAt(bounds: Bounds) {
  place(fitPopoverAnchor(bounds, { viewportWidth: untracked(windowSize).width }))
}

const pointAnchor = (press: PressEvent): Bounds => ({
  origin: press.pagePosition,
  size: { width: 0, height: 0 },
})

/**
 * Places the next draft's popover beside the draft's block, as an event's is,
 * once a view draws it inside `area`, the day on screen. If none does (the day
 * is full, or the view draws no blocks), it opens at `fallback` after a moment:
 * beside `area` unless given. A block wider than the popover places it at
 * `pointerX`, the click that made the draft, as a press on an event does.
 */
export function anchorDraftPopover(
  area: Rect | null,
  { fallback = beside(area), pointerX }: { fallback?: Bounds | null; pointerX?: number } = {},
) {
  place(fallback)
  draftArea = area
  draftPointerX = pointerX
  const waiting = ++wait
  waitingForDraft.set(true)
  setTimeout(() => {
    if (waiting === wait) waitingForDraft.set(false)
  }, DRAFT_BLOCK_WAIT_MS)
}

/** Whether the new-event popover waits for its draft's block, unopened. */
export const draftPopoverWaiting = () => waitingForDraft()

/** Called once in every event block: the draft's places the popover waiting for it. */
export function placesDraftPopover(event: () => CalendarEvent, block: () => ViewRef | undefined) {
  effect(() => {
    if (isDraftEvent(event()) && waitingForDraft()) void placeAtBlock(block, wait)
  })
}

async function placeAtBlock(block: () => ViewRef | undefined, waiting: number) {
  const measured = await block()?.measure()
  if (!measured || waiting !== wait) return
  const bounds = { origin: measured.pagePosition, size: measured.bounds.size }
  place(
    fitPopoverAnchor(clipTo(bounds, draftArea), {
      pointerX: draftPointerX,
      viewportWidth: untracked(windowSize).width,
    }),
  )
}

/** `bounds` cut to the rows of `area`: a draft scrolled out of sight opens at its edge. */
function clipTo(bounds: Bounds, area: Rect | null): Bounds {
  if (!area) return bounds
  const clamp = (y: number) => Math.min(Math.max(y, area.y), area.y + area.height)
  const top = clamp(bounds.origin.y)
  const bottom = clamp(bounds.origin.y + bounds.size.height)
  return {
    origin: { x: bounds.origin.x, y: top },
    size: { width: bounds.size.width, height: bottom - top },
  }
}

/** Beside the day, vertically centered, if either side has room (not in single-day view). */
function beside(area: Rect | null): Bounds | null {
  if (!area) return null
  const { width, height } = untracked(windowSize)
  const fitted = fitPopoverAnchor(
    { origin: { x: area.x, y: height / 2 }, size: { width: area.width, height: 0 } },
    { viewportWidth: width },
  )
  // A collapsed anchor means neither side fits.
  return fitted.size.width ? fitted : null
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
