import { platform, View } from "nsh"
import { currentWindow, Window } from "nsh/desktop"

import { createPluginData, PluginData } from "@/features/settings/plugins/plugin-updates"

import { Toaster } from "@/ui/toaster"

import { needsNativeDecorations } from "@/api/internal"
import { isMacOS, isWindows } from "@/platform/os"

import { NAV_ITEMS, SettingsSidebar } from "./SettingsSidebar"
import { SETTINGS_WINDOW, setSettingsOpen, settingsOpen, settingsTab } from "./window-state"

// GTK gives a dialog a title bar of its own; Omarchy's compositor draws one, with its close button.
const settingsFrameless = platform.os === "linux" && !needsNativeDecorations()

function SettingsPanel() {
  const win = currentWindow()
  const plugins = createPluginData()

  return (
    <PluginData.Provider value={plugins}>
      <View class="flex-1 flex-row bg-background text-foreground">
        {/* Keep the draggable area on the side with the window controls. */}
        <SettingsSidebar topInset={win.titleBar().right > 0 ? 0 : win.titleBar().height} />
        <View class="min-h-0 min-w-0 flex-1">
          <If when={win.titleBar().right > 0}>
            <View
              class="shrink-0"
              style={{ height: win.titleBar().height }}
              desktop={{ windowDrag: true }}
            />
          </If>
          <Each of={NAV_ITEMS} key={(item) => item.tab}>
            {(item) => (
              <If when={settingsTab() === item().tab}>
                <View class="min-h-0 min-w-0 flex-1 flex-row">{item().page()}</View>
              </If>
            )}
          </Each>
        </View>
        <Toaster />
      </View>
    </PluginData.Provider>
  )
}

/**
 * Settings, in a window of its own over the main one, as in the old app. A dialog:
 * Escape closes it once nothing in it takes the key.
 */
export function SettingsWindow() {
  return (
    <Window
      id={SETTINGS_WINDOW}
      kind="dialog"
      title="Settings"
      defaultSize={{ width: 800, height: 500 }}
      resizable={false}
      titleBar={isMacOS || isWindows ? { style: "hidden" } : undefined}
      frame={settingsFrameless ? "none" : undefined}
      open={settingsOpen()}
      onOpenChange={(event) => setSettingsOpen(event.open)}
    >
      <SettingsPanel />
    </Window>
  )
}
