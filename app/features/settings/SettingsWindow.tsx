import { platform, View } from "nsh"
import { currentWindow, Window } from "nsh/desktop"

import { createPluginData, PluginData } from "@/features/settings/plugins/plugin-updates"

import { Toaster } from "@/ui/toaster"

import { needsNativeDecorations } from "@/api/internal"

import { NAV_ITEMS, SettingsSidebar } from "./SettingsSidebar"
import { SETTINGS_WINDOW, setSettingsOpen, settingsOpen, settingsTab } from "./window-state"

const isMacOS = platform.os === "macos"
// GTK gives a dialog a title bar of its own; Omarchy's compositor draws one, with its close button.
const settingsFrameless = platform.os === "linux" && !needsNativeDecorations()

function SettingsPanel() {
  const win = currentWindow()
  const plugins = createPluginData()

  return (
    <PluginData.Provider value={plugins}>
      <View class="flex-1 flex-row bg-background text-foreground">
        {/* macOS draws its traffic lights over the sidebar, which keeps the title bar's height
          clear (and draggable); the pages run to the top, with only the sidebar's edge between. */}
        <SettingsSidebar topInset={win.titleBar().height} />
        <View class="min-h-0 min-w-0 flex-1">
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
      titleBar={isMacOS ? { style: "hidden" } : undefined}
      frame={settingsFrameless ? "none" : undefined}
      open={settingsOpen()}
      onOpenChange={(event) => setSettingsOpen(event.open)}
    >
      <SettingsPanel />
    </Window>
  )
}
