# Event editor

## Time zones

The zone helpers are described in `app/models/event-time/README.md`. This is how `inputs/DateTimeSelect.tsx` uses them.

The timezone row only appears when the event's zone differs from the viewer's, or after the user asks for it via "Add timezone".

An event stored in another zone opens showing the viewer's clock (`withRangeViewerZone`: same instants, viewer's zone) with the time, date, and zone inputs locked, so an edit can't land in a zone the user isn't looking at. The zone row names the viewer's zone while locked, since that is the zone the shown times are in. Its switch button ("Switch to event's time zone to edit") flips the inputs to the stored wallclock and zone and unlocks them; the same button switches back.

`DateTimeSelect` keeps the unlocked zone rather than a boolean, so another event's zone starts locked even when the editor stays mounted between events. A zone the user just picked is unlocked.
