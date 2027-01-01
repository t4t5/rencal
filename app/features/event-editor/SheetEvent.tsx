import { Scroll } from "nsh"

import { annotating } from "@/dev/annotate/annotate"
import { inspectable } from "@/dev/annotate/inspect"
import { ComposeEventInner } from "@/features/compose/ComposeEvent"
import { closeDraftPopover, draftPopoverOpen } from "@/features/compose/draft"

import { RightSheet } from "@/ui/sheet"

import { eventKey } from "@/models/cal-events"

import { EditEvent } from "./EditEvent"
import { activeEvent, setActiveEventKey } from "./editor-state"
import { requestSave } from "./recurrence"

/** The narrow window's event: a sheet from the right, in place of the popover. */
export function SheetEvent() {
  const shown = () => {
    const event = activeEvent()
    return event ? [event] : []
  }
  return (
    <RightSheet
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
      <Scroll
        ref={inspectable("Event sheet", "features/event-editor/SheetEvent.tsx", { floating: true })}
        class="flex-1 min-h-0"
      >
        <If when={draftPopoverOpen()}>
          <ComposeEventInner autoFocusSummary onCreated={closeDraftPopover} />
        </If>
        <Each of={shown()} key={eventKey}>
          {(event) => <EditEvent event={event()} onRequestSave={requestSave} />}
        </Each>
      </Scroll>
    </RightSheet>
  )
}
