import { Sheet } from "nsh/base"

import { annotating } from "@/dev/annotate/annotate"
import { ComposeEventInner } from "@/features/compose/ComposeEvent"
import { closeDraftPopover, draftPopoverOpen } from "@/features/compose/draft"

import { eventKey } from "@/models/cal-events"

import { EditEvent } from "./EditEvent"
import { EventSheetContent } from "./EventSheetContent"
import { activeEvent, setActiveEventKey } from "./editor-state"
import { requestSave } from "./recurrence"

/** The narrow window's event: a sheet from the right, in place of the popover. */
export function SheetEvent() {
  const shown = () => {
    const event = activeEvent()
    return event ? [event] : []
  }
  return (
    <Sheet
      side="right"
      open={!!activeEvent() || draftPopoverOpen()}
      onOpenChange={(event) => {
        // Annotate mode's presses and Escape aren't leaving.
        if (event.open || annotating()) return
        if (draftPopoverOpen()) closeDraftPopover()
        else setActiveEventKey(null)
      }}
      backdropClass="bg-overlay"
      popupClass="w-3/4 min-w-72 max-w-sm border-l border-border bg-background shadow-lg"
    >
      <If when={draftPopoverOpen()}>
        <EventSheetContent>
          <ComposeEventInner autoFocusSummary onCreated={closeDraftPopover} />
        </EventSheetContent>
      </If>
      <Each of={shown()} key={eventKey}>
        {(event) => <EditEvent sheet event={event()} onRequestSave={requestSave} />}
      </Each>
    </Sheet>
  )
}
