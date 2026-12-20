import {
  cleanup,
  computed,
  createMotion,
  effect,
  keymap,
  linkedSignal,
  reduceMotion,
  View,
  type ViewRef,
} from "nsh"

import { ComposeEventInner } from "@/components/event-parts/ComposeEvent"
import { createPopupStops, PopupStops, STOP_PLACE } from "@/components/event-parts/popup-stops"

import { inspectable } from "@/lib/inspect"
import { cn } from "@/lib/utils"

import { calendarCovered } from "@/stores/commands"
import { draftCardOpen, stopDrafting } from "@/stores/draft"
import { COMPOSE_ANIMATION } from "@/themes/motion"

import { bindFlightCard, isFlying, startFlight } from "./FlyAnimation"
import { SidebarToolbar } from "./SidebarToolbar"

function DraftCard(props: { onLayout: () => void }) {
  let card: ViewRef | undefined
  const motion = createMotion()
  cleanup(bindFlightCard(() => card, motion))

  return (
    <View class="relative z-20 pt-4" onLayout={props.onLayout}>
      {/* Bound only for the flight: see createSettlingMotion. */}
      <View ref={card} class="rounded-(--radius-xl) bg-card" style={isFlying() ? motion.style : {}}>
        <ComposeEventInner onBeforeCreate={startFlight} onCreated={stopDrafting} />
      </View>
    </View>
  )
}

function DraftSection() {
  let region: ViewRef | undefined
  const open = computed(() => draftCardOpen() || isFlying())
  // Let the inputs size themselves before opening. After a flight the card
  // has faded away, so drop it immediately and start fresh on the next draft.
  const ready = linkedSignal(isFlying)
  const expanded = computed(() => open() && (ready() || reduceMotion()))
  effect(() => {
    const show = expanded()
    if (reduceMotion()) return
    region?.animateLayout(COMPOSE_ANIMATION)
    if (show || !ready()) return
    // Clip the full-size card as the calendar slides back up. Typing again
    // before it finishes cancels the unmount and reverses the slide.
    const timer = setTimeout(() => ready.set(false), COMPOSE_ANIMATION.duration)
    cleanup(() => clearTimeout(timer))
  })

  return (
    <View
      ref={region}
      class={cn(!isFlying() && "overflow-hidden", !expanded() && "h-0")}
      style={{ pointerEvents: open() ? "auto" : "none" }}
      accessibilityElementsHidden={!open()}
    >
      <If when={open() || (!reduceMotion() && ready())}>
        <DraftCard onLayout={() => ready.set(true)} />
      </If>
    </View>
  )
}

/**
 * Tab moves from the compose field to the card's title and returns from
 * its last field. Shift+Tab follows the same loop in reverse.
 */
function useComposeTab() {
  const { registry, stops, focused } = createPopupStops()
  effect(() => {
    const list = stops()
    const compose = list.find((entry) => entry.place === STOP_PLACE.compose)
    const title = list.find((entry) => entry.place === STOP_PLACE.title)
    const last = list[list.length - 1]
    if (!compose || !title || !last || !draftCardOpen() || calendarCovered()) return
    const at = focused()
    const keys: Record<string, () => void> = {}
    if (at === compose.place) {
      keys.tab = () => title.stop.focus()
      keys["shift+tab"] = () => last.stop.focus()
    }
    if (at === title.place) keys["shift+tab"] = () => compose.stop.focus()
    if (at === last.place) keys.tab = () => compose.stop.focus()
    if (Object.keys(keys).length) cleanup(keymap.bind(keys, { when: "always" }))
  })
  return registry
}

/** The compose button, and under it the draft card once something's been typed. */
export function SidebarHeader() {
  const stops = useComposeTab()
  return (
    <View
      ref={inspectable("Sidebar header", "components/sidebar/header/SidebarHeader.tsx")}
      class="relative z-20 p-(--layout-padding) pb-0"
    >
      <PopupStops.Provider value={stops}>
        <SidebarToolbar />
        <DraftSection />
      </PopupStops.Provider>
    </View>
  )
}
