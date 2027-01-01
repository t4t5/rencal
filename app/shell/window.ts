// The main window itself: its frame, and coming forward when a later launch asks.
import { appInfo, cleanup, effect, token, UrlScheme, windowSize } from "nsh"
import { Application, currentWindow } from "nsh/desktop"

import { appliedTheme } from "@/ui/theme"

import {
  listenFocusWindow,
  needsNativeDecorations,
  openLaunchArgs as sendLaunchArgs,
} from "@/api/internal"
import { logger } from "@/platform/logger"
import { isMacOS, isWindows } from "@/platform/os"

const MD_BREAKPOINT = 768
// macOS's traffic lights are this tall, whatever the bar's height.
const TRAFFIC_LIGHTS = 14

/** Below md the sidebar fills the window and events open in a sheet. */
export const isWideWindow = () => windowSize().width >= MD_BREAKPOINT

/** Match the themed toolbar. Windows fills its right corner with caption buttons. */
function toolbarTitleBar() {
  appliedTheme()
  const height = token("control-height") + 2 * token("layout-padding")
  if (isWindows) return { style: "hidden", height } as const
  // macOS 26 places the traffic lights as far from the left as from the top.
  const inset = (height - TRAFFIC_LIGHTS) / 2
  return { style: "hidden", height, controlsOffset: { x: inset, y: inset } } as const
}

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
  if (isMacOS || isWindows) {
    effect(() => win.set({ titleBar: toolbarTitleBar() }))
  }
  const reopen = () => win.focus()
  cleanup(listenFocusWindow(reopen).unlisten)
  cleanup(Application.on("reopen", reopen))
  // NSH delivers these on both initial and subsequent launches. On Linux
  // secondInstance would deliver the same arguments a second time.
  cleanup(UrlScheme.on("open", ({ url }) => openLaunchArgs([url])))
  cleanup(Application.on("openFiles", ({ paths }) => openLaunchArgs(paths)))
}
