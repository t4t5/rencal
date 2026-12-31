/** Host-only operations that are not part of the public renCal client. */
export {
  deleteRecurringSeries,
  getStoredEvent,
  replaceEvent,
  splitRecurringSeriesAt,
  type ReplaceEventInput,
  type SplitRecurringSeriesInput,
} from "@/api/calendar-events"
export {
  respondToCommand,
  takePendingCommands,
  type CommandInvocation,
  type CommandOutcome,
  type CommandRequest,
} from "@/api/commands"
export { emitAppEvent, listenFocusWindow } from "@/api/notifications"
export {
  checkOnline,
  isAnnotateEnabled,
  needsNativeDecorations,
  openLaunchArgs,
  pickPath,
  saveScreenshot,
  takePendingEventLinks,
  takePendingIcsFile,
} from "@/api/platform"
