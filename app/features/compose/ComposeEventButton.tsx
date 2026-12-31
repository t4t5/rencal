import { computed, effect, reduceMotion, View, type ViewRef } from "nsh"

import { PlusIcon } from "@/icons"
import { Button } from "@/ui/button"
import { cn } from "@/ui/cn"
import { COMPOSE_ANIMATION } from "@/ui/theme/motion"
import { Tooltip } from "@/ui/tooltip"

import { ComposeEventInput } from "./ComposeEventInput"
import { isFlying } from "./FlyAnimation"
import { isDrafting, startDrafting, stopDrafting } from "./draft"

/**
 * The "+": pressed, it grows into the natural-language input. The input is always
 * there, under the button, so opening and closing are the same resize.
 */
export function ComposeEventButton() {
  let field: ViewRef | undefined
  const expanded = computed(() => isDrafting() || isFlying())
  effect(() => {
    expanded()
    if (!reduceMotion()) field?.animateLayout(COMPOSE_ANIMATION)
  })

  return (
    <View ref={field} class={cn("relative", expanded() ? "w-full" : "w-(--control-height)")}>
      <ComposeEventInput expanded={expanded()} onExit={stopDrafting} />
      <If when={!expanded()}>
        <View
          class="absolute inset-0"
          tooltip={<Tooltip label="Create new event" placement="bottom" />}
        >
          <Button
            variant="secondary"
            size="icon"
            glass
            class="w-full"
            testID="compose-event"
            accessibilityLabel="Create new event"
            onPress={startDrafting}
          />
        </View>
      </If>
      <View
        class={cn(
          "absolute inset-0 items-center justify-center transition-opacity duration-150 motion-reduce:transition-none",
          expanded() && "opacity-0",
        )}
        style={{ pointerEvents: "none" }}
      >
        <PlusIcon />
      </View>
    </View>
  )
}
