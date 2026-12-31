import { View } from "nsh"
import { titleBar } from "nsh/desktop"

import { ComposeEventButton } from "@/features/compose/ComposeEventButton"
import { InvitesBadge } from "@/features/invites/InvitesBadge"
import { SearchButton } from "@/features/search/SearchButton"
import { openSettings } from "@/features/settings/window-state"
import { CommandTooltip } from "@/features/shortcuts/CommandTooltip"
import { SyncStatus } from "@/features/sync/SyncStatus"
import { isWideWindow } from "@/shell/window"

import { SettingsIcon } from "@/icons"
import { Button } from "@/ui/button"
import { cn } from "@/ui/cn"

/** The "+", and in a narrow window what the main header would have held. */
export function SidebarToolbar() {
  return (
    <View
      class={cn("flex-row items-center gap-3", isWideWindow() && "justify-end")}
      // Clears the macOS traffic lights; the "+" sits at the right end, so this only
      // shows once it grows into the input.
      style={{ paddingLeft: titleBar().left }}
    >
      <ComposeEventButton />
      <If when={!isWideWindow()}>
        <View class="flex-1" desktop={{ windowDrag: true }} />
        <View class="flex-row items-center gap-2">
          <SyncStatus />
          <InvitesBadge />
          <View tooltip={<CommandTooltip text="Settings" action="app.settings" />}>
            <Button
              variant="ghost"
              size="icon"
              glass
              accessibilityLabel="Settings"
              onPress={() => openSettings()}
            >
              <SettingsIcon />
            </Button>
          </View>
          <SearchButton />
        </View>
      </If>
    </View>
  )
}
