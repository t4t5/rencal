import { split } from "nsh"
import { Popover as BasePopover, type PopoverProps } from "nsh/base"

import { surfaceShadow } from "@/ui/theme"
import { POP_END, popStart, popTransition } from "@/ui/theme/motion"

import { cn } from "./cn"

export const popupSurface = (shadow = "shadow-md") =>
  cn(
    "rounded-(--radius-md) bg-popover text-popover-foreground",
    surfaceShadow("popover") ?? cn("border border-border", shadow),
  )

/** Content anchored to `trigger`; set `popupClass` for its width and padding. */
export function Popover(props: PopoverProps) {
  const [own, rest] = split(props, ["popupClass"])
  return (
    <BasePopover
      offset={4}
      margin={8}
      {...rest}
      popupClass={cn(popupSurface(), popTransition(props.placement), own.popupClass ?? "w-72 p-4")}
      popupStartingClass={popStart(props.placement)}
      popupEndingClass={POP_END}
    />
  )
}
