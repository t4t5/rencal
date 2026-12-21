import type { EventDateInfo } from "@/models/event-time"

/** How long before an event starts that its "Join" button appears. */
const JOIN_LEAD_MINUTES = 10

/** Whether an event is about to start, or still in progress, so a "Join" button makes sense. */
export const isWithinJoinWindow = (
  dateInfo: Pick<EventDateInfo, "startMs" | "endMs">,
  nowMs: number,
): boolean => nowMs >= dateInfo.startMs - JOIN_LEAD_MINUTES * 60_000 && nowMs < dateInfo.endMs
