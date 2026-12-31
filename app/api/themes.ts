import {
  Config,
  Omarchy,
  Themes,
  type ExternalTheme,
  type ExternalThemeError,
  type ExternalThemeFont,
  type ExternalThemeFonts,
  type ExternalThemesSnapshot,
  type FontStyle,
  type OmarchyColors,
  type ThemeMode,
  type ThemeSettings,
} from "rencal/native"

export type {
  ExternalTheme,
  ExternalThemeError,
  ExternalThemeFont,
  ExternalThemeFonts,
  ExternalThemesSnapshot,
  FontStyle,
  OmarchyColors,
  ThemeMode,
  ThemeSettings,
}

/** Loose and plugin themes; `external-themes-changed` reports later edits. */
export function listExternalThemes(): Promise<ExternalThemesSnapshot> {
  return Themes.listExternal()
}

/** Lazily read the manifest-declared WOFF2 faces owned by an installed plugin theme. */
export function loadExternalThemeFonts(themeId: string): Promise<ExternalThemeFonts> {
  return Themes.loadFonts(themeId)
}

/** The active Omarchy palette, or null when Omarchy is not installed. */
export function getOmarchyColors(): Promise<OmarchyColors | null> {
  return Omarchy.getColors()
}

/** The theme settings in config.toml, or the defaults when it has none. */
export function getConfiguredTheme(): Promise<ThemeSettings> {
  return Config.getTheme()
}

export function setConfiguredTheme(settings: ThemeSettings): Promise<void> {
  return Config.setTheme(settings)
}

export const themes = {
  listExternal: listExternalThemes,
  loadFonts: loadExternalThemeFonts,
  getOmarchyColors,
  getConfigured: getConfiguredTheme,
  setConfigured: setConfiguredTheme,
} as const
