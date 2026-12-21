import baseline from "../../../../app/theme.json"
import { themes as appThemes } from "../../../../app/themes/manifest"
import ren from "../../../../app/themes/ren.json"
import type { ThemeVars } from "../../lib/theme-css"

export const styleOf = (vars: ThemeVars) =>
  Object.entries(vars)
    .map(([name, value]) => `${name}: ${value}`)
    .join("; ")

// NSH stores custom properties without the CSS prefix.
const varsFor = (vars: Record<string, string>): ThemeVars =>
  Object.fromEntries(Object.entries(vars).map(([key, value]) => [`--${key}`, value]))

const defaults = baseline.cssVars.theme
export const REN_VARS = {
  "--background": defaults.background,
  "--foreground": defaults.foreground,
  "--muted-foreground": defaults["muted-foreground"],
  "--primary": defaults.primary,
  "--surface-tint": defaults["surface-tint"],
  "--surface-tint-step": "5%",
  ...varsFor(ren.vars),
}

export const THEMES = appThemes.map((theme) => ({
  id: theme.id,
  name: theme.name,
  appearance: theme.appearance,
  vars: theme.id === "ren" ? REN_VARS : varsFor(theme.vars),
}))
