import { View } from "nsh"

import { inspectable } from "@/dev/annotate/inspect"
import { Agenda } from "@/features/agenda/Agenda"
import { Minical } from "@/features/minical/Minical"
import { isWideWindow } from "@/shell/window"

import { cn } from "@/ui/cn"

import { sidebarCollapsed } from "@/stores/sidebar"

import { SidebarHeader } from "./SidebarHeader"

export function Sidebar() {
  return (
    <View
      class={cn(
        "shrink-0 overflow-hidden",
        !isWideWindow() ? "flex-1" : sidebarCollapsed() ? "w-0" : "w-[300px]",
      )}
    >
      {/* Keeps its width while the frame around it collapses, so it slides out. */}
      <View
        ref={inspectable("Sidebar", "shell/sidebar/Sidebar.tsx")}
        class={cn(
          "flex-1 flex-col bg-sidebar",
          isWideWindow() && "w-[300px] self-end border-r border-border",
        )}
      >
        <SidebarHeader />
        <Minical />
        <Agenda />
      </View>
    </View>
  )
}
