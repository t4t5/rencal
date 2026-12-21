import { Text } from "nsh"

import { cn } from "@/ui/cn"
import { ItemContent, ItemMedia } from "@/ui/item"
import { Select } from "@/ui/select"
import { StatusDot } from "@/ui/status-dot"
import { typography } from "@/ui/theme"

import type { ResponseStatus } from "@/models/cal-events"

const OPTIONS: { value: ResponseStatus; title: string }[] = [
  { value: "accepted", title: "Accepted" },
  { value: "declined", title: "Declined" },
  { value: "tentative", title: "Maybe" },
]

export function RsvpSelect(props: {
  status?: ResponseStatus | null
  onRsvp: (response: ResponseStatus) => void
}) {
  const selected = () => OPTIONS.find((option) => option.value === props.status)
  return (
    <Select
      class="w-full"
      triggerClass="w-full"
      items={OPTIONS}
      value={props.status ?? null}
      onChange={(value) => value && props.onRsvp(value as ResponseStatus)}
      accessibilityLabel="My status"
      leading={(item) => <StatusDot status={item.value as ResponseStatus} />}
      label={
        <>
          <ItemMedia>
            <StatusDot status={props.status} />
          </ItemMedia>
          <ItemContent>
            <Text
              class={cn(
                typography.body(),
                "truncate",
                selected() ? "text-foreground" : "text-placeholder-foreground",
              )}
            >
              {selected()?.title ?? "My status"}
            </Text>
          </ItemContent>
        </>
      }
    />
  )
}
