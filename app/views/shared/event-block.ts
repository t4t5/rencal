/* What the blocks of every view share: an event's colors, state and menu. */
import { type ContextMenuEvent, type PressEvent, type ViewRef } from "nsh"
import { Menu } from "nsh/desktop"

import { selectedItem } from "@/features/agenda/agenda-state"
import { canCreate, draftCardOpen } from "@/features/compose/draft"
import { isDraftEvent } from "@/features/compose/draft-to-event"
import { createEventAt, dragRole } from "@/features/event-drag/drag"
import { triggerDelete } from "@/features/event-editor/delete"
import { triggerDuplicate } from "@/features/event-editor/duplicate"
import { activeEvent, setActiveEventKey } from "@/features/event-editor/editor-state"
import { anchorPopover, pressEvent } from "@/features/event-editor/popover"

import { eventPaint } from "@/ui/theme/event-paint"

import type { CalendarEvent } from "@/models/cal-events"
import { eventKey } from "@/models/cal-events"
import { getUserResponseStatus, isEventReadonly } from "@/models/event-utils"
import { calendarOf, calendars } from "@/stores/calendar"

export const UNTITLED = "Untitled event"

export const paintOf = (event: CalendarEvent) =>
  eventPaint(event.color ?? calendarOf(event.calendarSlug)?.color ?? null)

/** Open, or selected in the agenda: on any day the event spans. */
export function isSelected(event: CalendarEvent) {
  const key = eventKey(event)
  const active = activeEvent()
  return (active !== null && eventKey(active) === key) || selectedItem()?.key === key
}

/** Invitations not accepted are drawn hollow and faded. */
export function isTentative(event: CalendarEvent) {
  const status = getUserResponseStatus(event, calendars())
  return status === "declined" || status === "needs-action"
}

export const isDeclined = (event: CalendarEvent) =>
  getUserResponseStatus(event, calendars()) === "declined"

export { isDraftEvent }

/** Leave the draft and drag preview at full strength while composing. */
export function blockOpacity(event: CalendarEvent) {
  const role = dragRole(event)
  if (role === "source") return "opacity-40"
  if (isTentative(event) || (draftCardOpen() && !isDraftEvent(event) && role !== "preview")) {
    return "opacity-50"
  }
}

/** A filled block's surface, whatever state the event is in. */
export function blockStyle(event: CalendarEvent) {
  const paint = paintOf(event)
  const role = dragRole(event)
  const draft = isDraftEvent(event)
  const hollow = role !== "preview" && (draft || isTentative(event))
  const fill = isSelected(event) ? paint.selectedFill : paint.fill
  return {
    backgroundColor: draft ? `${paint.color}26` : hollow ? "transparent" : fill,
    borderWidth: hollow ? 1 : 0,
    borderStyle: "dashed" as const,
    borderColor: paint.color,
    boxShadow:
      role === "preview"
        ? `0 0 0 1.5px ${paint.color}`
        : draft
          ? `0 0 0 2px ${paint.color}40`
          : undefined,
    pointerEvents: role === "preview" ? ("none" as const) : ("auto" as const),
  }
}

/** A press on a block: drafts have their popover open already. */
export function pressBlock(event: CalendarEvent, block: ViewRef | undefined, press: PressEvent) {
  if (!isDraftEvent(event)) void pressEvent(event, block, press)
}

/** The menu of an event's block. */
export function openEventMenu(
  event: CalendarEvent,
  block: ViewRef | undefined,
  { pagePosition }: ContextMenuEvent,
) {
  if (isDraftEvent(event)) return
  const editable = !isEventReadonly(event, calendars())
  void Menu.popup(
    [
      {
        label: "Edit event",
        onSelect: () => void anchorPopover(block).then(() => setActiveEventKey(eventKey(event))),
      },
      editable &&
        canCreate() && {
          label: "Duplicate event",
          onSelect: () => triggerDuplicate(event),
        },
      editable && { label: "Delete event", onSelect: () => triggerDelete(event) },
    ],
    pagePosition,
  )
}

/** The menu of a day, wherever its view hears a secondary click. */
export function openDayMenu({ pagePosition }: ContextMenuEvent) {
  void Menu.popup(
    [{ label: "Create event", onSelect: () => createEventAt(pagePosition) }],
    pagePosition,
  )
}
