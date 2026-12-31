import { EventPopup } from "@/features/event-editor/PopoverEditEvent"
import { draftPopoverAnchor } from "@/features/event-editor/popover"

import { isMacOS } from "@/platform/os"

import { ComposeEventInner } from "./ComposeEvent"
import { closeDraftPopover, draftPopoverOpen } from "./draft"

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
      source="features/compose/PopoverNewEvent.tsx"
      focusTitle
      anchor={draftPopoverAnchor()}
      onDismiss={closeDraftPopover}
    >
      <ComposeEventInner autoFocusSummary={!isMacOS} onCreated={closeDraftPopover} />
    </EventPopup>
  )
}
