import { type JSX, View } from "nsh"

import { controlSurface } from "@/ui/theme"

import { cn } from "./cn"

/** A field with an icon or button beside its input: this is the box, not the input. */
export function InputGroup(props: { class?: string; readOnly?: boolean; children?: JSX.Element }) {
  return (
    <View
      class={cn(
        "group min-h-(--control-height) w-full flex-row items-center gap-2 rounded-(--radius-md) border border-transparent px-2",
        !props.readOnly &&
          "hover:border-input focus-within:border-transparent focus-within:hover:border-transparent focus-within:bg-secondary",
        controlSurface(),
        props.class,
      )}
    >
      {props.children}
    </View>
  )
}
