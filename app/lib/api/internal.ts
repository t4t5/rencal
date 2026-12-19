/** Host-only operations that are not part of the public renCal client. */
export {
  deleteRecurringSeries,
  getStoredEvent,
  replaceEvent,
  splitRecurringSeriesAt,
  type ReplaceEventInput,
  type SplitRecurringSeriesInput,
} from "@/lib/api/calendar-events"
export {
  respondToCommand,
  takePendingCommands,
  type CommandInvocation,
  type CommandOutcome,
  type CommandRequest,
} from "@/lib/api/commands"
export { emitAppEvent, listenFocusWindow } from "@/lib/api/notifications"
export {
  checkOnline,
  isAnnotateEnabled,
  needsNativeDecorations,
  openLaunchArgs,
  pickPath,
  saveScreenshot,
  takePendingEventLinks,
  takePendingIcsFile,
} from "@/lib/api/platform"
