/*
 * Liquid Glass on the chrome that floats over the calendar: the header's
 * controls and dropdowns. macOS draws it from 26; elsewhere these surfaces keep
 * their theme fills, so each helper gives `undefined` there.
 *
 * The color is the glass's tint (`--glass-control`, `--glass-popup`): a fill
 * over the glass would hide it, so the surface's own background, border and
 * theme shadow give way. Panes, cards and the event editor stay opaque, and
 * glass is never as large as a pane: macOS composites it again on every frame.
 */
import { platform, token, type ViewStyle } from "nsh"

import { activeAppearance, appliedTheme } from "@/ui/theme"

const CAPSULE = 9999
// A macOS 26 menu's corners, and its rows' inside its 4 pt padding.
const POPUP_RADIUS = 12

export const drawsGlass = platform.os === "macos" && Number.parseInt(platform.version, 10) >= 26

// The tints are theme tokens: reading the applied theme redraws a style with it.
const tint = (name: "glass-control" | "glass-popup") => {
  appliedTheme()
  return String(token(name))
}

/**
 * A control in the header: glass that swells under the pointer, plain glass
 * while disabled. It's a capsule whatever the theme's radius, as macOS draws
 * its own: the glass is the system's layer over the themed UI. Put it on the
 * pressable view itself, or the glass takes presses from the view around it.
 */
export function glassControl(interactive = true, on = drawsGlass): ViewStyle | undefined {
  if (!on) return undefined
  return {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderRadius: CAPSULE,
    borderCurve: "circular",
    glassEffect: interactive ? "regular interactive" : "regular",
    glassTintColor: tint("glass-control"),
  }
}

// macOS gives a popup's window no shadow, so the glass draws its own edge. In
// dark mode the light line is an inset: outside the edge the glass refracts it
// into bright smears.
const POPUP_EDGE = {
  dark: "0 0 0 0.5px rgba(0,0,0,0.48), 0 6px 20px rgba(0,0,0,0.42), inset 0 0 0 0.5px rgba(255,255,255,0.14)",
  light: "0 0 0 0.5px rgba(0,0,0,0.16), 0 6px 20px rgba(0,0,0,0.10)",
}

/**
 * A dropdown's popup: menus and selects, short rows over the calendar. It has
 * the system's corners, whatever the theme's radius; rows take `glassRow`.
 */
export function glassPopup(on = drawsGlass): ViewStyle | undefined {
  if (!on) return undefined
  return {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderRadius: POPUP_RADIUS,
    borderCurve: "continuous",
    boxShadow: POPUP_EDGE[activeAppearance()],
    // "regular", not "clear": with Reduce Transparency on, macOS draws "clear" opaque grey.
    glassEffect: "regular",
    glassTintColor: tint("glass-popup"),
  }
}

/** A row's classes in a glass popup: corners inside the popup's, and a light wash, not a slab. */
export const glassRow = () =>
  drawsGlass ? "rounded-[8px] hover:bg-secondary-hover focus:bg-secondary-hover" : undefined
