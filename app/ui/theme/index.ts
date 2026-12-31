/*
 * Draws a theme. `theme.json` is the baseline, with the derived tokens as var()
 * and color-mix(), so a theme only overrides primitives, as a `[data-theme]` CSS
 * rule did. What CSS derived with calc() is derived here, and NSH's `setTheme`
 * swaps the tokens natively.
 */
import { computed, nativeModule, setTheme, signal, type Theme } from "nsh"

import { cn } from "@/ui/cn"

import baseline from "@/theme.json"

import { createTypography, typographyDefaults } from "./typography"

const BASE_STEP = 5
const REM = 16

export type Appearance = "light" | "dark"
export type Vars = Record<string, string>

const BASELINE = baseline.cssVars.theme as Vars

/** Drawn as classes (`surfacesOf`): NSH reads a lone `var()` as a color, so they stay out of its file. */
const SHADOWS = [
  "card",
  "panel",
  "toolbar",
  "popover",
  "weekday",
  "month-day",
  "month-day-selected",
] as const
type Shadow = (typeof SHADOWS)[number]
const SURFACE_TOKENS = [
  "button-shadow",
  "button-shadow-active",
  "control",
  "control-shadow",
  ...SHADOWS.map((name) => `${name}-shadow`),
]

/** Tokens CSS themes set that NSH has no use for: they're read here, not drawn. */
const UNDRAWN = [
  "surface-tint-step",
  "text-weekday--transform",
  "text-weekday--font-weight",
  "text-day-number--font-weight",
  ...["heading", "button", "numerical"].flatMap((face) => [
    `text-${face}--transform`,
    `text-${face}--font-weight`,
    `text-${face}--letter-spacing`,
  ]),
]

function length(value: string | undefined): number | null {
  if (value === undefined) return null
  const number = Number.parseFloat(value)
  if (Number.isNaN(number)) return null
  return value.trim().endsWith("rem") ? number * REM : number
}

// The surfaces, and the white mixed into a fill to hover it. `--tooltip` has a
// fixed tint.
const stepped = (name: string, value: string) =>
  name !== "tooltip" && (value.includes("var(--surface-tint)") || value.includes("srgb, white"))

/** `--surface-tint-step` scales every surface mix; NSH's color-mix has no calc(). */
function steppedBaseline(step: number): Vars {
  if (step === BASE_STEP) return BASELINE
  return Object.fromEntries(
    Object.entries(BASELINE).map(([name, value]) => [
      name,
      stepped(name, value)
        ? value.replace(/(\d+(?:\.\d+)?)%/, (_, percent: string) => {
            return `${(Number(percent) * step) / BASE_STEP}%`
          })
        : value,
    ]),
  )
}

function derivedRadii(overrides: Vars): Vars {
  const radius = length(overrides.radius)
  if (radius === null) return {}
  return {
    "radius-xs": `${radius * 0.4}px`,
    "radius-sm": `${radius * 0.6}px`,
    "radius-md": `${radius * 0.8}px`,
    "radius-lg": `${radius}px`,
    "radius-xl": `${radius * 1.4}px`,
    // Square when --radius is 0, a pill otherwise.
    "radius-circle": `${radius * 1000}px`,
  }
}

function derivedControls(overrides: Vars): Vars {
  const height = length(overrides["control-height"])
  if (height === null) return {}
  return {
    "control-height-xs": `${height - 10}px`,
    "control-height-sm": `${height - 2}px`,
    "control-height-lg": `${height + 6}px`,
  }
}

const GENERIC_FAMILY = /^["']?(system-ui|sans-serif|ui-sans-serif|-apple-system)\b/

/**
 * NSH reads var() only in colors, so fonts and type sizes are resolved here:
 * `--font-heading: var(--font-sans)` takes that font, `--text-body` its size. A
 * font that is the system's is named `sans`, which NSH draws as it.
 */
function resolvedTypography(vars: Vars): Vars {
  const resolved: Vars = {}
  for (const [name, value] of Object.entries(vars)) {
    if (name.startsWith("font-")) {
      const font = resolveVars(value, vars)
      resolved[name] = name !== "font-sans" && (!font || GENERIC_FAMILY.test(font)) ? "sans" : font
    } else if (name.startsWith("text-") && value.includes("var(")) {
      resolved[name] = resolveVars(value, vars)
    }
  }
  return resolved
}

/** The toast stands out by inverting on a light page. */
const derivedToast = (mode: Appearance): Vars =>
  mode === "light" ? { toast: "var(--foreground)", "toast-foreground": "var(--background)" } : {}

/** Light glass is tinted with the page's own color, more strongly than dark glass. */
const derivedGlass = (mode: Appearance): Vars =>
  mode === "light"
    ? {
        "glass-control": "color-mix(in srgb, var(--background) 56%, transparent)",
        "glass-popup": "color-mix(in srgb, var(--popover) 34%, transparent)",
      }
    : {}

/** Every token of `overrides` over the baseline, with what's derived from them. */
function allVars(overrides: Vars, mode: Appearance): Vars {
  const step = Number.parseFloat(overrides["surface-tint-step"] ?? "") || BASE_STEP
  const vars: Vars = {
    ...steppedBaseline(step),
    ...derivedRadii(overrides),
    ...derivedControls(overrides),
    ...derivedToast(mode),
    ...derivedGlass(mode),
    ...typographyDefaults(),
    ...overrides,
  }
  return { ...vars, ...resolvedTypography(vars) }
}

/** The theme file of `overrides` over the baseline. */
export function themeFile(overrides: Vars, mode: Appearance): Theme {
  const vars = allVars(overrides, mode)
  for (const name of [...UNDRAWN, ...SURFACE_TOKENS]) delete vars[name]
  return { cssVars: { theme: vars } }
}

/**
 * `value` with its `var()`s replaced, fallbacks (`var(--a, var(--b))`) too: an
 * unset name, or one that refers back to itself, takes its fallback, else "".
 */
export function resolveVars(
  value: string,
  vars: Vars,
  seen: ReadonlySet<string> = new Set(),
): string {
  let out = ""
  let index = 0
  for (;;) {
    const start = value.indexOf("var(", index)
    if (start < 0) return out + value.slice(index)
    let end = start + 3
    for (let depth = 0; end < value.length; end++) {
      if (value[end] === "(") depth++
      else if (value[end] === ")" && --depth === 0) break
    }
    const inner = value.slice(start + 4, end)
    const comma = inner.indexOf(",")
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim().replace(/^--/, "")
    const own = vars[name]
    const replacement =
      own !== undefined && !seen.has(name)
        ? resolveVars(own, vars, new Set([...seen, name]))
        : comma < 0
          ? ""
          : resolveVars(inner.slice(comma + 1).trim(), vars, seen)
    out += value.slice(index, start) + replacement
    index = end + 1
  }
}

/** An arbitrary class: `shadow-[inset_1px_1px_0_#fff,…]`. */
const arbitrary = (utility: string, value: string) =>
  `${utility}-[${value
    .trim()
    .replace(/\s*,\s*/g, ",")
    .replace(/\s+/g, "_")}]`

export type Surfaces = {
  button: string
  control: string
  shadows: Partial<Record<Shadow, string>>
}

/** Resolve optional shadows and field fills once per theme, including private aliases. */
export function surfacesOf(overrides: Vars, mode: Appearance): Surfaces {
  const vars = allVars(overrides, mode)
  const resolve = (name: string) => overrides[name] && resolveVars(overrides[name], vars)
  const own = (name: string, utility: string, variant = "") => {
    const value = resolve(name)
    return value && value !== "none" ? variant + arbitrary(utility, value) : ""
  }
  const shadows: Surfaces["shadows"] = {}
  for (const name of SHADOWS) {
    const value = resolve(`${name}-shadow`)
    if (value) shadows[name] = value === "none" ? "shadow-none" : arbitrary("shadow", value)
  }
  return {
    shadows,
    button: cn(own("button-shadow", "shadow"), own("button-shadow-active", "shadow", "active:")),
    control: cn(own("control", "bg"), own("control-shadow", "shadow")),
  }
}

// Publish one snapshot after NSH accepts a theme. If setTheme throws, both
// the native tokens and everything derived here keep the previous theme.
type AppliedTheme = { overrides: Vars; mode: Appearance }
const applied = signal<AppliedTheme | null>(null)
export const appliedTheme = () => applied()
export const activeAppearance = () => applied()?.mode ?? "dark"
const overrides = () => applied()?.overrides ?? {}
const surfaces = computed(() => surfacesOf(overrides(), activeAppearance()))

export const surfaceShadow = (name: Shadow) => surfaces().shadows[name]
export const buttonSurface = () => surfaces().button
export const controlSurface = () => surfaces().control
export const { typography, emphasis } = createTypography(overrides, () =>
  allVars(overrides(), activeAppearance()),
)

export function applyTheme(overrides: Vars, mode: Appearance) {
  setTheme(themeFile(overrides, mode))
  applied.set({ overrides, mode })
}

/** A theme's colors by token, for painting it without drawing the app with it. */
export function themeColors(overrides: Vars, mode: Appearance): Promise<Vars> {
  const file = JSON.stringify(themeFile(overrides, mode))
  // Looked up, not imported: the SDK bundles this file. Settings only; view
  // plugins' engines have no `Backend` (`plugins/view_host.rs`).
  const { Backend } = nativeModule<{
    Backend: { themeColors(json: string, dark: boolean): Promise<Vars> }
  }>("rencal/native")
  return Backend.themeColors(file, mode === "dark")
}
