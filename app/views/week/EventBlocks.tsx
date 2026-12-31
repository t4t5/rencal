import { type AnimatedNode, signal, Text, untracked, View, type ViewRef } from "nsh"

import { dayAt } from "@/features/event-drag/day-hits"
import { activeDrag, dragRole, eventDragHandlers, isDraggable } from "@/features/event-drag/drag"
import { type ResizeEdge, resizeEdgeAt } from "@/features/event-drag/event-drag"
import { placesDraftPopover } from "@/features/event-editor/popover"
import type { Spanning } from "@/views/month/layout"
import {
  blockOpacity,
  blockStyle,
  isDeclined,
  isDraftEvent,
  isTentative,
  openEventMenu,
  paintOf,
  pressBlock,
  UNTITLED,
} from "@/views/shared/event-block"
import { type AllDayBar, type TimedBlock } from "@/views/shared/layout"

import { cn, FOCUS_RING } from "@/ui/cn"
import { typography } from "@/ui/theme"
import { Tooltip } from "@/ui/tooltip"

import { DAY_MINUTES, formatTime } from "@/models/event-time"
import { timeFormat } from "@/stores/settings"

import { eventBox } from "./grid"
import type { TimedItem } from "./layout"

const PADDING = 6
const STRIPE = 4

export const LANE_HEIGHT = 20

type DisplayMode = "xs" | "sm" | "md" | "lg"

// Thresholds are the shortest durations whose block fits each mode's lines at 48px per hour.
function displayModeFor(block: TimedBlock<TimedItem>): DisplayMode {
  // The block's own day: an event crossing midnight has a block on each day.
  const minutes = Math.round((block.height / 100) * DAY_MINUTES)
  if (minutes < 45) return "xs"
  if (minutes < 60) return "sm"
  if (minutes < 75) return "md"
  return "lg"
}

export function TimedEventBlock(props: {
  block: () => TimedBlock<TimedItem>
  dayWidth: () => number
}) {
  let block: ViewRef | undefined
  const event = () => props.block().item.event
  const mode = () => displayModeFor(props.block())
  const box = () => eventBox(props.block(), props.dayWidth())
  const paint = () => paintOf(event())
  const role = () => dragRole(event())
  const stripe = () => !isTentative(event()) && !isDraftEvent(event())
  const start = () => formatTime(event().start, timeFormat())
  const end = () => formatTime(event().end, timeFormat())
  const separator = () => (mode() === "sm" ? "-" : "–")
  // An end on another day reads as a time on this one, so blocks crossing midnight show the start only.
  const timeRange = (dash: string) =>
    props.block().item.endMinutes > DAY_MINUTES ? start() : `${start()} ${dash} ${end()}`
  const summary = () => event().summary || UNTITLED

  // The edge a press `y` points below the block's top would resize. The hover
  // cursor and the press use the same test, so the cursor matches what a press does.
  const edgeAt = (y: number): ResizeEdge | null =>
    untracked(() =>
      isDraggable(event()) ? resizeEdgeAt({ top: 0, bottom: box().height }, y) : null,
    )
  const hoverEdge = signal<ResizeEdge | null>(null)
  const resizeEdge = (point: { x: number; y: number }) => {
    const column = dayAt(point.x, point.y, "timed")
    return column ? edgeAt(point.y - column.rect.y - untracked(box).top) : null
  }

  return (
    <View
      ref={block}
      role="button"
      testID={role() === "preview" ? "drag-preview" : `event:${event().summary}`}
      tooltip={
        event().id && !activeDrag() ? (
          <Tooltip
            placement="right"
            delay={500}
            label={[summary(), timeRange("–"), event().location].filter(Boolean).join("\n")}
          />
        ) : undefined
      }
      onPress={(press) => pressBlock(event(), block, press)}
      onContextMenu={(menu) => openEventMenu(event(), block, menu)}
      onMouseMove={(mouse) =>
        hoverEdge.set(
          mouse.pressedButton || untracked(activeDrag) ? null : edgeAt(mouse.position.y),
        )
      }
      onMouseLeave={() => hoverEdge.set(null)}
      {...eventDragHandlers({ event, kind: "block", block: () => block, resizeEdge })}
      {...placesDraftPopover(event, () => block)}
      class={cn(
        "absolute overflow-hidden rounded-(--radius-sm) ring-1 ring-background",
        FOCUS_RING,
        mode() === "xs" && "flex-row items-baseline gap-1 pt-px",
        mode() === "sm" && "pt-0.5",
        (mode() === "md" || mode() === "lg") && "py-1",
        blockOpacity(event()),
      )}
      style={{
        top: box().top,
        height: box().height,
        left: box().left,
        width: box().width,
        paddingLeft: PADDING + (stripe() ? STRIPE : 0),
        paddingRight: PADDING + box().coveredWidth,
        ...blockStyle(event()),
        zIndex: role() === "preview" ? 10 : undefined,
        cursor: hoverEdge() ? "ns-resize" : undefined,
      }}
    >
      <If when={stripe()}>
        <View
          class="absolute left-0 top-0 bottom-0 w-1"
          style={{ backgroundColor: paint().color }}
        />
      </If>
      <Text
        class={cn(
          typography.caption(),
          "font-medium leading-tight",
          (mode() === "xs" || mode() === "sm") && "truncate",
          mode() === "xs" && "min-w-0 flex-1",
          mode() === "lg" && "line-clamp-2",
          isDeclined(event()) && "line-through",
        )}
        style={{ color: paint().foreground }}
      >
        {summary()}
      </Text>
      <Text
        class={cn(
          "leading-tight opacity-70",
          mode() === "xs"
            ? cn(typography.micro(), "shrink-0")
            : cn(typography.caption(), "truncate"),
        )}
        style={{ color: paint().foreground }}
      >
        {mode() === "xs" ? start() : timeRange(separator())}
      </Text>
    </View>
  )
}

export function AllDayBarBlock(props: {
  bar: () => AllDayBar<Spanning>
  left: () => number
  width: () => number
  /** How far the title moves right to stay on screen while the bar starts left of it. */
  titleShift?: () => AnimatedNode
}) {
  let block: ViewRef | undefined
  const event = () => props.bar().item.event
  const paint = () => paintOf(event())
  const role = () => dragRole(event())

  return (
    <View
      class="absolute justify-center"
      style={{
        left: props.left(),
        width: props.width(),
        top: props.bar().lane * LANE_HEIGHT,
        height: LANE_HEIGHT,
        paddingLeft: 2,
        paddingRight: 3,
        pointerEvents: "box-none",
      }}
    >
      <View
        ref={block}
        role="button"
        testID={role() === "preview" ? "drag-preview" : `event:${event().summary}`}
        onPress={(press) => pressBlock(event(), block, press)}
        onContextMenu={(menu) => openEventMenu(event(), block, menu)}
        {...eventDragHandlers({ event, kind: "pill", block: () => block })}
        {...placesDraftPopover(event, () => block)}
        class={cn(
          "justify-center px-(--event-padding-inline) py-px rounded-(--radius-xs) overflow-hidden",
          FOCUS_RING,
          blockOpacity(event()),
        )}
        style={blockStyle(event())}
      >
        <View style={props.titleShift ? { translate: [props.titleShift(), 0] } : undefined}>
          <Text
            class={cn(
              typography.caption(),
              "leading-4 truncate",
              isDeclined(event()) && "line-through",
            )}
            style={{ color: paint().foreground }}
          >
            {event().summary || UNTITLED}
          </Text>
        </View>
      </View>
    </View>
  )
}
