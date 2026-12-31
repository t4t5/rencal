// Settings' own window: whether it's open, on which page, and has the keyboard.
import { signal } from "nsh"
import { focusedWindow, Window } from "nsh/desktop"

const open = signal(false)
const page = signal("general")

export const SETTINGS_WINDOW = "settings"

export const settingsOpen = () => open()
export const settingsTab = () => page()
export const settingsFocused = () => focusedWindow()?.id === SETTINGS_WINDOW

/** Opens Settings' window, or brings it forward when it's open already. */
export function openSettings() {
  if (open()) Window.get(SETTINGS_WINDOW)?.focus()
  else open.set(true)
}

export const setSettingsOpen = (next: boolean) => open.set(next)
export const setSettingsTab = (tab: string) => page.set(tab)
