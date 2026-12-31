import { describe, expect, test as it } from "nsh/test"

import classic from "@/themes/classic.json"
import { themes } from "@/themes/manifest"
import ren from "@/themes/ren.json"

import baseline from "@/theme.json"

import { resolveVars, surfacesOf, themeColors, themeFile, type Vars } from "./index"
import { boldableFaces, createTypography, facesOf, typographyDefaults } from "./typography"

const tokens = baseline.cssVars.theme as Vars

const LENGTH_OR_FONT =
  /^(radius|control-|layout-|panel-padding|sidebar-gap|minical-|month-|event-padding|lane-|font-|text-)/
const colorNames = Object.keys(tokens).filter((name) => !LENGTH_OR_FONT.test(name))

const fileVars = (overrides: Vars, mode: "light" | "dark" = "dark"): Vars =>
  themeFile(overrides, mode).cssVars.theme as Vars

describe("themeFile", () => {
  it("scales the baseline's surfaces by the theme's step, and leaves a theme's own alone", () => {
    const vars = fileVars({
      "surface-tint-step": "10%",
      selected: "color-mix(in srgb, var(--surface-tint) 18%, transparent)",
    })
    expect(vars.hover).toBe("color-mix(in srgb, var(--surface-tint) 10%, transparent)")
    expect(vars.accent).toBe("color-mix(in srgb, var(--surface-tint) 30%, transparent)")
    expect(vars.selected).toBe("color-mix(in srgb, var(--surface-tint) 18%, transparent)")
    expect(vars["primary-hover"]).toBe("color-mix(in srgb, white 10%, var(--primary))")
    expect(vars.tooltip).toBe(tokens.tooltip)
    expect(vars["surface-tint-step"]).toBeUndefined()
  })

  it("derives the radius scale from --radius, keeping what a theme sets", () => {
    const vars = fileVars({ radius: "10px", "radius-circle": "4px" })
    expect(vars["radius-md"]).toBe("8px")
    expect(vars["radius-lg"]).toBe("10px")
    expect(vars["radius-circle"]).toBe("4px")
    expect(fileVars({ radius: "0.5rem" })["radius-lg"]).toBe("8px")
    expect(fileVars({})["radius-md"]).toBe("0px")
  })

  it("derives control heights from --control-height", () => {
    expect(fileVars({ "control-height": "40px" })["control-height-xs"]).toBe("30px")
  })

  it("takes a theme's type scale over the baseline's", () => {
    const vars = fileVars({ "text-sm": "11px", "text-sm--line-height": "14px" })
    expect(vars["text-sm"]).toBe("11px")
    expect(vars["text-sm--line-height"]).toBe("14px")
    expect(vars["text-xs"]).toBe(tokens["text-xs"])
  })

  it("resolves a font token that points at another", () => {
    const vars = fileVars({ "font-sans": "Pixel, Tahoma", "font-mono": "var(--font-sans)" })
    expect(vars["font-mono"]).toBe("Pixel, Tahoma")
    expect(fileVars({ "font-mono": "var(--font-display)" })["font-mono"]).toBe("sans")
    expect(fileVars({ "font-mono": "var(--font-mono)" })["font-mono"]).toBe("sans")
  })

  it("inverts the toast on light themes", () => {
    expect(fileVars({}, "light").toast).toBe("var(--foreground)")
    expect(fileVars({}, "dark").toast).toBe("var(--popover)")
  })

  it("tints light glass more strongly, and lets a theme set its own tint", () => {
    expect(fileVars({}, "dark")["glass-popup"]).toContain("42%")
    expect(fileVars({}, "light")["glass-popup"]).toContain("34%")
    expect(fileVars({ "glass-control": "#fff4" }, "light")["glass-control"]).toBe("#fff4")
  })
})

describe("typography", () => {
  it("gives every role and face a baseline value that its default resolves to", () => {
    const resolved = fileVars({})
    for (const name of Object.keys(typographyDefaults())) {
      expect([name, tokens[name]]).toEqual([name, resolved[name]])
    }
  })

  it("sizes roles from a theme's scale, its own role tokens, then the legacy heading token", () => {
    const vars = fileVars({
      "text-sm": "11px",
      "text-sm--line-height": "14px",
      "text-heading": "13px",
      "text-caption": "10px",
    })
    expect(vars["text-body"]).toBe("11px")
    expect(vars["text-body--line-height"]).toBe("14px")
    expect(vars["text-section"]).toBe("11px")
    expect(vars["text-title"]).toBe("13px")
    expect(vars["text-display"]).toBe("13px")
    expect(vars["text-title--line-height"]).toBe(tokens["text-base--line-height"])
    expect(vars["text-caption"]).toBe("10px")
  })

  it("styles day labels without changing the time beside an event", () => {
    const overrides = {
      "font-mono": "Pixel",
      "text-numerical-sm": "10px",
      "text-numerical": "12px",
      "text-weekday--transform": "none",
      "text-day-number--font-weight": "bold",
    }
    const vars = fileVars(overrides)
    const { typography } = createTypography(
      () => overrides,
      () => vars,
    )
    expect(vars["text-weekday"]).toBe("10px")
    expect(vars["text-day-number"]).toBe("12px")
    expect(typography.weekday("font-medium").endsWith("normal-case font-medium")).toBe(true)
    expect(typography.dayNumber().endsWith("font-bold")).toBe(true)
    expect(typography.numerical().includes("font-bold")).toBe(false)
  })

  it("draws faces in the theme's fonts, the mono font unless it sets one", () => {
    expect(fileVars({})["font-heading"]).toBe(tokens["font-mono"])
    const vars = fileVars({ "font-sans": "Pixel, Tahoma", "font-mono": "var(--font-sans)" })
    expect(vars["font-numerical"]).toBe("Pixel, Tahoma")
    expect(fileVars({ "font-button": "system-ui, sans-serif" })["font-button"]).toBe("sans")
  })

  it("leaves no var() in fonts and sizes, which setTheme would reject", () => {
    const vars = fileVars({
      "font-sans": '"Pixelated MS Sans Serif", Tahoma, sans-serif',
      "font-mono": "var(--font-sans)",
      "text-sm": "11px",
      "text-heading": "13px",
      "text-button": "11px",
    })
    const unresolved = Object.entries(vars).filter(
      ([name, value]) => /^(font|text)-/.test(name) && value.includes("var("),
    )
    expect(unresolved).toEqual([])
  })

  it("reads each face's case and weight", () => {
    expect(facesOf({})).toEqual({
      heading: "font-(family-name:--font-heading) uppercase font-normal",
      button: "font-(family-name:--font-button) uppercase font-medium",
      numerical: "font-(family-name:--font-numerical) uppercase font-normal",
    })
    const faces = facesOf({
      "text-heading--transform": "none",
      "text-heading--font-weight": "700",
      "text-button--font-weight": "bold",
    })
    expect(faces.heading).toBe("font-(family-name:--font-heading) normal-case font-bold")
    expect(faces.button).toBe("font-(family-name:--font-button) uppercase font-bold")
  })

  it("draws no bold in Geist Mono, which has none", () => {
    expect(boldableFaces(themeFile({}, "dark").cssVars.theme as Vars)).toEqual({
      heading: false,
      button: false,
      numerical: false,
    })
    expect(boldableFaces(themeFile(classic.vars, "dark").cssVars.theme as Vars)).toEqual({
      heading: true,
      button: true,
      numerical: true,
    })
  })
})

describe("surfaces", () => {
  it("resolves var() chains and falls back", () => {
    const vars = { a: "var(--b)", b: "#fff" }
    expect(resolveVars("inset 1px 0 var(--a), 0 0 var(--c, red)", vars)).toBe(
      "inset 1px 0 #fff, 0 0 red",
    )
  })

  it("turns a theme's bevels into classes", () => {
    const surfaces = surfacesOf(
      {
        light: "#fff",
        raised: "inset 1px 1px 0 var(--light), inset -1px -1px 0 #000",
        "button-shadow": "var(--raised)",
        "button-shadow-active": "inset 1px 1px 0 #000",
        control: "#ffffff",
        "control-shadow": "none",
      },
      "light",
    )
    expect(surfaces.button).toBe(
      "shadow-[inset_1px_1px_0_#fff,inset_-1px_-1px_0_#000] active:shadow-[inset_1px_1px_0_#000]",
    )
    expect(surfaces.control).toBe("bg-[#ffffff]")
  })

  it("keeps them out of the theme file, which NSH would reject", async () => {
    const overrides = {
      raised: "inset 1px 1px 0 #fff",
      "button-shadow": "var(--raised)",
      "button-shadow-active": "var(--raised)",
      control: "var(--background)",
      "control-shadow": "var(--raised)",
    }
    const vars = fileVars(overrides, "light")
    expect(
      ["button-shadow", "button-shadow-active", "control", "control-shadow"].filter(
        (name) => name in vars,
      ),
    ).toEqual([])
    await themeColors(overrides, "light")
  })

  it("resolves panel and grid shadows outside the native color tokens", async () => {
    const overrides = {
      edge: "inset 1px 1px var(--foreground)",
      "panel-shadow": "var(--edge)",
      "month-day-shadow": "var(--edge), inset -1px 0 #333",
      "month-day-selected-shadow": "inset 0 0 0 2px var(--primary)",
      "popover-shadow": "none",
    }
    expect(surfacesOf(overrides, "dark").shadows).toEqual({
      panel: "shadow-[inset_1px_1px_#ffffff]",
      "month-day": "shadow-[inset_1px_1px_#ffffff,inset_-1px_0_#333]",
      "month-day-selected": "shadow-[inset_0_0_0_2px_#f56313]",
      popover: "shadow-none",
    })
    const vars = fileVars(overrides)
    expect(Object.keys(vars).filter((name) => name.endsWith("-shadow"))).toEqual([])
    await themeColors(overrides, "dark")
  })

  it("lets day backgrounds differ from selected rows and week headings", async () => {
    const selection = { selected: "#123456", "selected-foreground": "#ffffff" }
    const defaults = await themeColors(selection, "light")
    expect(defaults["day-selected"]).toBe(defaults.selected)
    expect(defaults["weekday-selected-foreground"]).toBe(defaults["muted-foreground"])
    expect(defaults["weekday-selected"]).toBe("#00000000")
    const custom = await themeColors(
      {
        ...selection,
        "day-selected": "#eeeeee",
        "day-selected-foreground": "#333333",
        "weekday-selected": "var(--selected)",
        "weekday-selected-foreground": "var(--selected-foreground)",
      },
      "light",
    )
    expect(custom["day-selected"]).toBe("#eeeeeeff")
    expect(custom["day-selected-foreground"]).toBe("#333333ff")
    expect(custom["weekday-selected"]).toBe("#123456ff")
    expect(custom["weekday-selected-foreground"]).toBe("#ffffffff")
  })

  it("leaves the kit's look to themes without them", () => {
    expect(surfacesOf({}, "dark")).toEqual({ button: "", control: "", shadows: {} })
  })
})

describe("built-in themes", () => {
  for (const { id, appearance, vars } of themes) {
    it(`${id} resolves every color token`, async () => {
      const colors = await themeColors(vars, appearance)
      const unresolved = colorNames.filter((name) => !/^#[0-9a-f]{8}$/.test(colors[name] ?? ""))
      expect(unresolved).toEqual([])
    })

    it(`${id} resolves each color it adds`, async () => {
      const colors = await themeColors(vars, appearance)
      const added = Object.entries(vars).filter(
        ([name, value]) => !(name in tokens) && /#|var\(|color-mix|^white$/.test(value),
      )
      const undrawn = /^(font-|text-|surface-tint-step)/
      expect(
        added.filter(([name]) => !undrawn.test(name) && !colors[name]).map(([name]) => name),
      ).toEqual([])
    })
  }

  it("mixes surfaces as CSS does", async () => {
    const colors = await themeColors(ren.vars, "dark")
    expect(colors.background).toBe("#131313ff")
    expect(colors.hover).toBe("#ffffff0d")
    expect(colors.card).toBe("#1f1f1fff")
    expect(colors.overlay).toBe("#00000080")
    expect(colors["primary-hover"]).toBe("#f66b1fff")
  })
})
