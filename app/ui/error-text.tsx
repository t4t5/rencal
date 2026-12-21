import { Text } from "nsh"

import { typography } from "@/ui/theme"

import { cn } from "./cn"

export function ErrorText(props: { message: string | null | undefined; class?: string }) {
  return (
    <If when={props.message}>
      <Text class={cn(typography.body(), "text-destructive", props.class)}>{props.message}</Text>
    </If>
  )
}
