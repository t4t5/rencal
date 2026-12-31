import { Backend, DeepLinks, type EventDeepLink } from "rencal/native"

/** Whether new windows need OS-drawn decorations on this platform/compositor. */
export function needsNativeDecorations(): boolean {
  return Backend.needsNativeDecorations()
}

/** Whether annotate mode is enabled (`RENCAL_ANNOTATE`). */
export function isAnnotateEnabled(): boolean {
  return Backend.annotateEnabled()
}

/** Saves a window screenshot for annotate mode; resolves with its path. */
export function saveScreenshot(): Promise<string> {
  return Backend.saveScreenshot()
}

/** Shows the system open dialog for a folder or file; resolves with the chosen path or null. */
export function pickPath(
  folder: boolean,
  title: string,
  extensions: string[],
): Promise<string | null> {
  return Backend.pickPath(folder, title, extensions)
}

/** Whether the machine currently has a default network route. */
export function checkOnline(): Promise<boolean> {
  return Backend.isOnline()
}

/** Passes `rencal:` links or file paths delivered at launch to the backend. */
export function openLaunchArgs(args: string[]): Promise<void> {
  return Backend.openLaunchArgs(args)
}

/** Drain `rencal://` event links queued since the last call. */
export function takePendingEventLinks(): Promise<EventDeepLink[]> {
  return DeepLinks.takePendingEventLinks()
}

/** The next .ics file the OS asked renCal to open, if any. Taking it removes it. */
export function takePendingIcsFile(): Promise<string | null> {
  return DeepLinks.takePendingIcsFile()
}
