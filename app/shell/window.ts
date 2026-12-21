// The main window itself: its frame, and coming forward when a later launch asks.
import { appInfo, cleanup, platform, UrlScheme, windowSize } from "nsh"
import { Application, currentWindow } from "nsh/desktop"

import {
  listenFocusWindow,
  needsNativeDecorations,
  openLaunchArgs as sendLaunchArgs,
} from "@/api/internal"
import { logger } from "@/platform/logger"

const MD_BREAKPOINT = 768

/** Below md the sidebar fills the window and events open in a sheet. */
export const isWideWindow = () => windowSize().width >= MD_BREAKPOINT

function openLaunchArgs(args: string[]) {
  void sendLaunchArgs(args).catch((error: unknown) =>
    logger.error("Failed to open launch arguments", error),
  )
}

/** Called while the root renders, where `currentWindow()` is the main window. */
export function startWindow() {
  const win = currentWindow()
  // Where there's no visible close button, closing hides the window and the app
  // stays for its reminders. Development runs quit, or they'd linger unseen.
  if (!appInfo().development && !needsNativeDecorations()) {
    win.set({ closeOnPress: false })
    cleanup(win.on("closePress", () => win.hide()))
  }
  // NSH windows close independently: an open Settings would keep the app running.
  cleanup(win.on("close", () => Application.quit()))
  // GTK's "hidden" keeps a close button, which a tiling compositor's windows don't
  // have, and "default" draws no bar there and the system's on stacking ones.
  if (platform.os === "macos") win.set({ titleBar: { style: "hidden" } })
  const reopen = () => win.focus()
  cleanup(listenFocusWindow(reopen).unlisten)
  cleanup(Application.on("reopen", reopen))
  // NSH delivers these on both initial and subsequent launches. On Linux
  // secondInstance would deliver the same arguments a second time.
  cleanup(UrlScheme.on("open", ({ url }) => openLaunchArgs([url])))
  cleanup(Application.on("openFiles", ({ paths }) => openLaunchArgs(paths)))
}
