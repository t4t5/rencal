import { type JSX, Text, token, View } from "nsh"
import { titleBar } from "nsh/desktop"

import { inspectable } from "@/dev/annotate/inspect"
import { CommandTooltip } from "@/features/shortcuts/CommandTooltip"
import { formatHotkeyKey } from "@/features/shortcuts/ShortcutKeys"
import { actionKeys, composeNewEvent } from "@/features/shortcuts/command-dispatch"
import { activeView, setCalendarView, views } from "@/features/view-switching/views"

import { CheckIcon, ChevronDownIcon, PlusIcon, SidebarIcon } from "@/icons"
import { Button, buttonClass, buttonLabelClass } from "@/ui/button"
import { cn } from "@/ui/cn"
import { glassControl } from "@/ui/glass"
import { Menu, MenuItem } from "@/ui/menu"
import { controlSurface, surfaceShadow, typography } from "@/ui/theme"

import { formatGroupName, getGroupOptions } from "@/models/calendar-groups"
import { today } from "@/models/event-time"
import { isWindows } from "@/platform/os"
import { activeGroup, navigateToDate, setActiveGroup } from "@/stores/calendar"
import { groups } from "@/stores/settings"
import { sidebarCollapsed, toggleSidebar } from "@/stores/sidebar"

import { ToolbarActions } from "./ToolbarActions"
import { toolbarPaddingY } from "./window"

/** A dropdown that looks like a secondary button, as the old select button did. */
function SelectMenu(props: { label: string; children?: JSX.Element }) {
  return (
    <Menu
      align="end"
      popupClass="w-48"
      trigger={
        <View
          style={glassControl()}
          class={cn(
            buttonClass("secondary", "default", glassControl() !== undefined),
            !glassControl() && controlSurface(),
            "min-w-24 justify-between",
          )}
        >
          <Text class={buttonLabelClass("secondary")}>{props.label}</Text>
          <ChevronDownIcon class="size-3 shrink-0" color={String(token("muted-foreground"))} />
        </View>
      }
    >
      {props.children}
    </Menu>
  )
}

function CheckSlot(props: { checked: boolean }) {
  return (
    <View class="size-4 items-center justify-center">
      <If when={props.checked}>
        <CheckIcon class="size-4" />
      </If>
    </View>
  )
}

function CalendarViewDropdown() {
  const shortcut = (id: string) =>
    actionKeys(`view.switch:${id}`)?.split("+").map(formatHotkeyKey).join("+")
  return (
    <SelectMenu label={activeView().name}>
      <Each of={views()} key={(view) => view.id}>
        {(view) => (
          <MenuItem class="gap-3" onSelect={() => setCalendarView(view().id)}>
            <CheckSlot checked={activeView().id === view().id} />
            <Text class={cn(typography.body(), "flex-1")}>{view().name}</Text>
            <If when={shortcut(view().id)}>
              {(keys) => (
                <Text class={cn(typography.caption(), "text-muted-foreground")}>{keys()}</Text>
              )}
            </If>
          </MenuItem>
        )}
      </Each>
    </SelectMenu>
  )
}

/** Switches the active calendar group; hidden unless there are at least two. */
function GroupSwitcher() {
  const options = () => getGroupOptions(groups())
  return (
    <If when={options().length >= 2}>
      <SelectMenu label={formatGroupName(activeGroup())}>
        <Each of={options()}>
          {(name) => (
            <MenuItem class="gap-3" onSelect={() => setActiveGroup(name())}>
              <CheckSlot checked={activeGroup() === name()} />
              <Text class={cn(typography.body(), "flex-1")}>{formatGroupName(name())}</Text>
            </MenuItem>
          )}
        </Each>
      </SelectMenu>
    </If>
  )
}

/** Hides the sidebar as well as bringing it back, from the same place. */
function ToggleSidebarButton() {
  const label = () => (sidebarCollapsed() ? "Show sidebar" : "Hide sidebar")
  return (
    <View tooltip={<CommandTooltip text={label()} action="sidebar.toggle" />}>
      <Button
        variant="ghost"
        size="icon"
        glass
        accessibilityLabel={label()}
        onPress={toggleSidebar}
      >
        <SidebarIcon />
      </Button>
    </View>
  )
}

/** Stands in for the sidebar's compose button while the sidebar is hidden. */
function NewEventButton() {
  return (
    <If when={sidebarCollapsed()}>
      <View tooltip={<CommandTooltip text="Create new event" action="event.new" />}>
        <Button
          testID="toolbar-new-event"
          variant="ghost"
          size="icon"
          glass
          accessibilityLabel="Create new event"
          onPress={composeNewEvent}
        >
          <PlusIcon class="size-4" />
        </Button>
      </View>
    </If>
  )
}

export function MainHeader() {
  return (
    <View
      ref={inspectable("Main header", "shell/MainHeader.tsx")}
      class={cn("shrink-0 px-(--layout-padding)", surfaceShadow("toolbar"))}
      style={{ paddingVertical: toolbarPaddingY() }}
      desktop={{ windowDrag: true }}
    >
      {/* When space is tight, wrap the actions below navigation, clear of the caption buttons. */}
      <View
        class={cn("flex-row items-center gap-2", isWindows && "flex-wrap")}
        style={{
          paddingLeft: sidebarCollapsed() ? titleBar().left : 0,
          paddingRight: titleBar().right,
        }}
      >
        <View class="flex-row gap-2 items-center">
          <ToggleSidebarButton />
          <NewEventButton />
          <View tooltip={<CommandTooltip text="Go to Today" action="date.today" />}>
            <Button
              variant="secondary"
              glass
              label="Today"
              onPress={() => navigateToDate(today())}
            />
          </View>
        </View>
        <If when={!isWindows}>
          <View class="flex-1" />
        </If>
        <ToolbarActions>
          <GroupSwitcher />
          <CalendarViewDropdown />
        </ToolbarActions>
      </View>
    </View>
  )
}
