import { View } from "nsh"
import { titleBar } from "nsh/desktop"

import { ComposeEventButton } from "@/features/compose/ComposeEventButton"
import { isFlying } from "@/features/compose/FlyAnimation"
import { isDrafting } from "@/features/compose/draft"
import { ToolbarActions } from "@/shell/ToolbarActions"
import { isWideWindow } from "@/shell/window"

import { cn } from "@/ui/cn"

import { isWindows } from "@/platform/os"

/** The "+", and in a narrow window what the main header would have held. */
export function SidebarToolbar() {
  // The main header clears the Windows caption buttons when both panes are visible.
  const right = () => (isWideWindow() ? 0 : titleBar().right)
  return (
    <View
      class={cn(
        "flex-row items-center",
        isWindows ? "gap-2 flex-wrap" : "gap-3 justify-between",
        isWideWindow() && "justify-end",
      )}
      desktop={{ windowDrag: true }}
      style={{ paddingLeft: titleBar().left, paddingRight: right() }}
    >
      <ComposeEventButton />
      <If when={!isWideWindow()}>
        <View
          class={cn(
            "flex-row items-center gap-2",
            isWindows && (isDrafting() || isFlying() ? "hidden" : "flex-wrap"),
          )}
        >
          <ToolbarActions />
        </View>
      </If>
    </View>
  )
}
