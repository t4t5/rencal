import { cleanup, createMotion, effect, keymap, LayoutAnimation, View, type ViewRef } from "nsh"

import { ComposeEventInner } from "@/components/event-parts/ComposeEvent"
import { createPopupStops, PopupStops, STOP_PLACE } from "@/components/event-parts/popup-stops"

import { inspectable } from "@/lib/inspect"

import { calendarCovered } from "@/stores/commands"
import { isDrafting, draftText, stopDrafting } from "@/stores/draft"

import { bindFlightCard, isFlying, startFlight } from "./FlyAnimation"
import { SidebarToolbar } from "./SidebarToolbar"

function DraftCard() {
  let card: ViewRef | undefined
  const motion = createMotion()
  cleanup(bindFlightCard(() => card, motion))

  return (
    <View class="relative z-20 pt-4">
      <View ref={card} class="rounded-(--radius-xl) bg-card" style={motion.style}>
        <ComposeEventInner
          onBeforeCreate={startFlight}
          onCreated={() => {
            LayoutAnimation.easeInEaseOut()
            stopDrafting()
          }}
        />
      </View>
    </View>
  )
}

/**
 * Tab goes from the compose field down to the card's title, and from the card's
 * last field back up, as the web's order took it in Tauri; Shift+Tab goes round
 * the other way. The desktop's own order doesn't lead from one to the other.
 */
function useComposeTab() {
  const { registry, stops, focused } = createPopupStops()
  effect(() => {
    const list = stops()
    const compose = list.find((entry) => entry.place === STOP_PLACE.compose)
    const title = list.find((entry) => entry.place === STOP_PLACE.title)
    const last = list[list.length - 1]
    if (!compose || !title || !last || calendarCovered()) return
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
  const showDraft = () => (isDrafting() && draftText().length > 0) || isFlying()
  const stops = useComposeTab()
  return (
    <View
      ref={inspectable("Sidebar header", "components/sidebar/header/SidebarHeader.tsx")}
      class="relative z-20 p-(--layout-padding) pb-0"
    >
      <PopupStops.Provider value={stops}>
        <SidebarToolbar />
        <If when={showDraft()}>
          <DraftCard />
        </If>
      </PopupStops.Provider>
    </View>
  )
}
