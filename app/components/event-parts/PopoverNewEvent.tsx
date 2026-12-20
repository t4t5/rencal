import { isMacOS } from "@/lib/utils"

import { closeDraftPopover, draftPopoverOpen } from "@/stores/draft"

import { ComposeEventInner } from "./ComposeEvent"
import { EventPopup } from "./PopoverEditEvent"

export function PopoverNewEvent() {
  return (
    <If when={draftPopoverOpen()}>
      <NewEventPopup />
    </If>
  )
}

function NewEventPopup() {
  return (
    <EventPopup
      name="New event popover"
      source="components/event-parts/PopoverNewEvent.tsx"
      focusTitle
      onDismiss={closeDraftPopover}
    >
      <ComposeEventInner autoFocusSummary={!isMacOS} onCreated={closeDraftPopover} />
    </EventPopup>
  )
}
