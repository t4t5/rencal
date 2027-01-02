// The main window itself: its frame, and coming forward when a later launch asks.
import { appInfo, cleanup, effect, Notifications, token, UrlScheme, windowSize } from "nsh"
import { Application, currentWindow, Tray } from "nsh/desktop"

import { setSettingsOpen } from "@/features/settings/window-state"
import { appliedTheme } from "@/ui/theme"

import { api } from "@/api"
import {
  listenFocusWindow,
  needsNativeDecorations,
  openLaunchArgs as sendLaunchArgs,
} from "@/api/internal"
import { logger } from "@/platform/logger"
import { isMacOS, isWindows } from "@/platform/os"

const MD_BREAKPOINT = 768
const WINDOWS_TITLE_BAR_HEIGHT = 48
// macOS's traffic lights are this tall, whatever the bar's height.
const TRAFFIC_LIGHTS = 14

/** Below md the sidebar fills the window and events open in a sheet. */
export const isWideWindow = () => windowSize().width >= MD_BREAKPOINT

/** Center the themed controls in Windows' tall title bar, letting larger controls grow it. */
export function toolbarPaddingY() {
  appliedTheme()
  if (!isWindows) return token("layout-padding")
  return Math.max(0, (WINDOWS_TITLE_BAR_HEIGHT - token("control-height")) / 2)
}

/** Match the themed toolbar. Windows fills its right corner with caption buttons. */
function toolbarTitleBar() {
  const height = token("control-height") + 2 * toolbarPaddingY()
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

function startWindowsTray(reopen: () => void) {
  Tray.set({
    tooltip: "renCal",
    onClick: reopen,
    menu: [
      { label: "Open renCal", onSelect: reopen },
      { type: "separator" },
      { label: "Quit renCal", onSelect: () => Application.quit() },
    ],
  })
  cleanup(() => Tray.set(null))
  // The URL survives a restart and identifies the exact recurring occurrence.
  cleanup(
    Notifications.on("press", ({ id }) => {
      if (!id.startsWith("rencal://event?")) return
      reopen()
      openLaunchArgs([id])
    }),
  )
  cleanup(
    api.notifications.listen("reminder", ({ title, body, eventUrl }) => {
      void Notifications.show({ id: eventUrl, title, body }).catch((error: unknown) =>
        logger.error("Failed to show a reminder", error),
      )
    }).unlisten,
  )
}

/** Called while the root renders, where `currentWindow()` is the main window. */
export function startWindow() {
  const win = currentWindow()
  const reopen = () => win.focus()
  // Keep the app alive for reminders where the user can bring it back.
  // Development runs (including the Windows demo) quit on close.
  if (!appInfo().development && (isWindows || !needsNativeDecorations())) {
    if (isWindows) startWindowsTray(reopen)
    win.set({ closeOnPress: false })
    cleanup(
      win.on("closePress", () => {
        if (isWindows) setSettingsOpen(false)
        win.hide()
      }),
    )
  }
  // NSH windows close independently: an open Settings would keep the app running.
  cleanup(win.on("close", () => Application.quit()))
  // GTK's "hidden" keeps a close button, which a tiling compositor's windows don't
  // have, and "default" draws no bar there and the system's on stacking ones.
  if (isMacOS || isWindows) {
    effect(() => win.set({ titleBar: toolbarTitleBar() }))
  }
  cleanup(listenFocusWindow(reopen).unlisten)
  cleanup(Application.on("reopen", reopen))
  // NSH delivers these on both initial and subsequent launches. On Linux
  // secondInstance would deliver the same arguments a second time.
  cleanup(UrlScheme.on("open", ({ url }) => openLaunchArgs([url])))
  cleanup(Application.on("openFiles", ({ paths }) => openLaunchArgs(paths)))
}
