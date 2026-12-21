import { View } from "nsh"

import { inspectable } from "@/dev/annotate/inspect"
import { DraftSection, useComposeTab } from "@/features/compose/DraftSection"
import { PopupStops } from "@/features/event-editor/popup-stops"

import { SidebarToolbar } from "./SidebarToolbar"

/** The compose button, and under it the draft card once something's been typed. */
export function SidebarHeader() {
  const stops = useComposeTab()
  return (
    <View
      ref={inspectable("Sidebar header", "shell/sidebar/SidebarHeader.tsx")}
      class="relative z-20 p-(--layout-padding) pb-0"
    >
      <PopupStops.Provider value={stops}>
        <SidebarToolbar />
        <DraftSection />
      </PopupStops.Provider>
    </View>
  )
}
