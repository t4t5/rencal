import { type JSX, Text, View } from "nsh"

import { InvitesBadge } from "@/features/invites/InvitesBadge"
import { SearchButton } from "@/features/search/SearchButton"
import { openSettings } from "@/features/settings/window-state"
import { CommandTooltip } from "@/features/shortcuts/CommandTooltip"
import { formatHotkeyKey } from "@/features/shortcuts/ShortcutKeys"
import { actionKeys, runSafely } from "@/features/shortcuts/command-dispatch"
import type { CommandId } from "@/features/shortcuts/commands"
import { SyncStatus } from "@/features/sync/SyncStatus"

import { MoreHorizIcon, SettingsIcon } from "@/icons"
import { Button, buttonClass } from "@/ui/button"
import { cn } from "@/ui/cn"
import { Menu, MenuItem, MenuSeparator } from "@/ui/menu"
import { typography } from "@/ui/theme"
import { Tooltip } from "@/ui/tooltip"

import { isWindows } from "@/platform/os"

function ActionItem(props: { action: CommandId; label: string }) {
  const shortcut = () => actionKeys(props.action)?.split("+").map(formatHotkeyKey).join("+")
  return (
    <MenuItem onSelect={() => runSafely({ command: props.action }, "menu")}>
      <Text class={cn(typography.body(), "flex-1")}>{props.label}</Text>
      <If when={shortcut()}>
        {(keys) => <Text class={cn(typography.caption(), "text-muted-foreground")}>{keys()}</Text>}
      </If>
    </MenuItem>
  )
}

function MoreActions() {
  return (
    <Menu
      align="start"
      popupClass="w-64"
      trigger={
        <View
          accessibilityLabel="More actions"
          tooltip={<Tooltip label="More actions" placement="bottom" />}
          class={buttonClass("ghost", "icon")}
        >
          <MoreHorizIcon />
        </View>
      }
    >
      <ActionItem action="app.sync" label="Sync now" />
      <MenuSeparator />
      <ActionItem action="app.palette" label="Command palette" />
      <ActionItem action="app.shortcuts" label="Keyboard shortcuts" />
      <ActionItem action="app.settings" label="Settings" />
    </Menu>
  )
}

/** Shared by the main header and the narrow sidebar, which omits the view pickers. */
export function ToolbarActions(props: { children?: JSX.Element }) {
  if (isWindows) {
    return (
      <>
        {props.children}
        <SearchButton />
        <MoreActions />
        <SyncStatus hideWhenSynced />
        <InvitesBadge />
      </>
    )
  }

  return (
    <>
      <View class="flex-row gap-2 items-center">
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
      </View>
      {props.children}
      <SearchButton />
    </>
  )
}
