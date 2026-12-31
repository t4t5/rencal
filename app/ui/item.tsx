import { type JSX, token, View } from "nsh"
import { Button } from "nsh/base"

import { CloseIcon } from "@/icons"

import { cn } from "./cn"

/** A form row: its media, content and actions line up with the fields around it. */
export function Item(props: {
  variant?: "default" | "accent"
  class?: string
  children?: JSX.Element
}) {
  return (
    <View
      class={cn(
        "min-w-0 flex-row items-center gap-2 px-2",
        props.variant === "accent" &&
          "group h-(--control-height) rounded-(--radius-md) border border-transparent hover:bg-accent focus-within:bg-accent",
        props.class,
      )}
    >
      {props.children}
    </View>
  )
}

export function ItemMedia(props: { class?: string; children?: JSX.Element }) {
  return (
    <View class={cn("size-4 shrink-0 items-center justify-center", props.class)}>
      {props.children}
    </View>
  )
}

export function ItemContent(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("min-w-0 flex-1", props.class)}>{props.children}</View>
}

export function RemoveItemButton(props: { onPress?: () => void }) {
  return (
    <Button
      onPress={props.onPress}
      accessibilityLabel="Remove"
      class="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
    >
      <CloseIcon color={token("muted-foreground")} />
    </Button>
  )
}
