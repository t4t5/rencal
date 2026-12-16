import { type JSX, Text } from "nsh"
import { Tooltip as BaseTooltip } from "nsh/base"

import { cn } from "@/lib/utils"

import { typography } from "@/themes"
import { POP_END, popStart, popTransition } from "@/themes/motion"

/** Goes in a view's `tooltip` prop: `<View tooltip={<Tooltip label="Save" />}>`. */
export function Tooltip(props: {
  label?: string
  children?: JSX.Element
  open?: boolean
  class?: string
  placement?: "top" | "bottom" | "left" | "right"
  delay?: number
}) {
  return (
    <BaseTooltip
      open={props.open}
      placement={props.placement}
      delay={props.delay ?? 0}
      class={cn(
        "rounded-(--radius-md) bg-tooltip px-3 py-1.5",
        popTransition(props.placement ?? "top"),
        props.class,
      )}
      startingClass={popStart(props.placement ?? "top")}
      endingClass={POP_END}
    >
      {props.children ?? (
        <Text class={cn(typography.caption(), "text-tooltip-foreground")}>{props.label}</Text>
      )}
    </BaseTooltip>
  )
}
