import { type JSX, split, Text } from "nsh"
import {
  Menu as BaseMenu,
  MenuItem as BaseMenuItem,
  type MenuProps,
  MenuSeparator as BaseMenuSeparator,
} from "nsh/base"

import { glassPopup, glassRow } from "@/ui/glass"
import { typography } from "@/ui/theme"
import { POP_END, popStart, popTransition } from "@/ui/theme/motion"

import { cn } from "./cn"
import { popupSurface } from "./popover"

/** A dropdown of `MenuItem`s opened by `trigger`. */
export function Menu(props: MenuProps) {
  const [own, rest] = split(props, ["popupClass"])
  return (
    <BaseMenu
      offset={4}
      margin={8}
      {...rest}
      popupClass={cn(
        popupSurface(),
        "min-w-32 p-1",
        popTransition(props.placement),
        own.popupClass,
      )}
      popupStyle={glassPopup()}
      popupStartingClass={popStart(props.placement)}
      popupEndingClass={POP_END}
    />
  )
}

export function MenuItem(props: {
  label?: string
  destructive?: boolean
  disabled?: boolean
  checked?: boolean
  closeOnSelect?: boolean
  class?: string
  onSelect?: () => void
  children?: JSX.Element
}) {
  return (
    <BaseMenuItem
      disabled={props.disabled}
      checked={props.checked}
      closeOnSelect={props.closeOnSelect}
      onSelect={props.onSelect}
      class={cn(
        "flex-row items-center gap-2 rounded-(--radius-sm) px-2 py-1.5 hover:bg-accent focus:bg-accent disabled:opacity-50",
        glassRow(),
        props.class,
      )}
    >
      <If when={props.label}>
        <Text class={cn(typography.body(), props.destructive && "text-destructive")}>
          {props.label}
        </Text>
      </If>
      {props.children}
    </BaseMenuItem>
  )
}

export function MenuSeparator() {
  return <BaseMenuSeparator class="-mx-1 my-1 h-px bg-border" />
}
