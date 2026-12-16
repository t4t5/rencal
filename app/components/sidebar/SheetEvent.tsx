import { Scroll } from "nsh"
import { Sheet } from "nsh/base"

import { ComposeEventInner } from "@/components/event-parts/ComposeEvent"
import { EditEvent } from "@/components/event-parts/EditEvent"

import { eventKey } from "@/lib/cal-events"
import { inspectable } from "@/lib/inspect"

import { annotating } from "@/stores/annotate"
import { closeDraftPopover, draftPopoverOpen } from "@/stores/draft"
import { activeEvent, setActiveEventKey } from "@/stores/events"
import { requestSave } from "@/stores/recurrence"

/** The narrow window's event: a sheet from the right, in place of the popover. */
export function SheetEvent() {
  const shown = () => {
    const event = activeEvent()
    return event ? [event] : []
  }
  return (
    <Sheet
      open={!!activeEvent() || draftPopoverOpen()}
      side="right"
      onOpenChange={(event) => {
        // Annotate mode's presses and Escape aren't leaving.
        if (event.open || annotating()) return
        if (draftPopoverOpen()) closeDraftPopover()
        else setActiveEventKey(null)
      }}
      backdropClass="bg-overlay"
      popupClass="w-3/4 max-w-sm border-l border-border bg-background shadow-lg"
    >
      <Scroll
        ref={inspectable("Event sheet", "components/sidebar/SheetEvent.tsx", { floating: true })}
        class="flex-1 min-h-0"
      >
        <If when={draftPopoverOpen()}>
          <ComposeEventInner autoFocusSummary onCreated={closeDraftPopover} />
        </If>
        <Each of={shown()} key={eventKey}>
          {(event) => <EditEvent event={event()} onRequestSave={requestSave} />}
        </Each>
      </Scroll>
    </Sheet>
  )
}
