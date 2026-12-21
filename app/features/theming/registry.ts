import { themes } from "@/themes/manifest"
import omarchy from "@/themes/omarchy.json"
import type { Appearance, Vars } from "@/ui/theme"

export type ThemeSource = "builtin" | "external" | "plugin"

export type ThemeDescriptor = {
  id: string
  name: string
  appearance: Appearance
  source: ThemeSource
}

export const BUILTIN_DESCRIPTORS: ThemeDescriptor[] = themes.map((t) => ({
  id: t.id,
  name: t.name,
  appearance: t.appearance,
  source: "builtin",
}))

// Painted from the desktop's palette, so it's registered only on Omarchy and
// shown by syncing with the system rather than picked for a slot.
export const OMARCHY_THEME_ID = "omarchy"

export const isOmarchy = (id: string) => id === OMARCHY_THEME_ID

export const omarchyDescriptor = (appearance: Appearance): ThemeDescriptor => ({
  id: OMARCHY_THEME_ID,
  name: omarchy.name,
  appearance,
  source: "builtin",
})

export function builtinVars(id: string): Vars {
  if (isOmarchy(id)) return omarchy.vars
  return themes.find((theme) => theme.id === id)?.vars ?? {}
}

export function getDeclaredAppearance(
  id: string,
  descriptors: readonly ThemeDescriptor[],
): Appearance | null {
  return descriptors.find((theme) => theme.id === id)?.appearance ?? null
}
