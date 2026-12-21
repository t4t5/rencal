import { context, type ViewRef } from "nsh"

export type FocusClaim = () => ViewRef | undefined

/**
 * Where a `Button` with `autoFocus` asks its dialog for the focus. Apart from
 * `dialog.tsx`, so the view SDK's `Button` doesn't bring the app's dialogs along.
 */
export const DialogFocus = context<((claim: FocusClaim) => () => void) | null>(null)
