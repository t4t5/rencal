import { Backend } from "rencal/native"

import { rpc } from "@/rpc"
import type { EventDeepLink } from "@/rpc/bindings"

/** Whether new windows need OS-drawn decorations on this platform/compositor. */
export function needsNativeDecorations(): boolean {
  return Backend.needsNativeDecorations()
}

/** Moves the focus within the popover that has it, which NSH 0.9's own Tab can't do on macOS. */
export function stepPopupFocus(backward: boolean) {
  Backend.stepPopupFocus(backward)
}

/** Drain `rencal://` event links queued since the last call. */
export function takePendingEventLinks(): Promise<EventDeepLink[]> {
  return rpc.platform.take_pending_event_links()
}

/** The next .ics file the OS asked renCal to open, if any. Taking it removes it. */
export function takePendingIcsFile(): Promise<string | null> {
  return rpc.platform.take_pending_ics_file()
}
