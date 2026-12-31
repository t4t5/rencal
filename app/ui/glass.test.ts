import { describe, expect, test as it } from "nsh/test"

import { themes } from "@/themes/manifest"

import { glassControl, glassPopup } from "./glass"
import { themeFile, type Vars } from "./theme"

// What made glass look right, held so a later fill or edge change can't undo it.
describe("glass", () => {
  it("draws nothing of its own where the system draws no glass", () => {
    expect(glassControl(true, false)).toBeUndefined()
    expect(glassPopup(false)).toBeUndefined()
  })

  it("puts the color in the tint, never in a fill over the glass", () => {
    for (const style of [glassControl(true, true), glassControl(false, true), glassPopup(true)]) {
      expect(style?.backgroundColor).toBe("transparent")
      expect(style?.borderWidth).toBe(0)
      expect(style?.glassTintColor).toBeTruthy()
    }
  })

  it("swells controls under the pointer unless they're disabled, and keeps text on regular glass", () => {
    expect(glassControl(true, true)?.glassEffect).toBe("regular interactive")
    expect(glassControl(false, true)?.glassEffect).toBe("regular")
    expect(glassPopup(true)?.glassEffect).toBe("regular")
  })

  it("draws controls as capsules, not in the theme's radius", () => {
    expect(glassControl(true, true)?.borderRadius).toBe(9999)
    expect(glassControl(true, true)?.borderCurve).toBe("circular")
  })

  it("gives a popup the system's corners, not the theme's", () => {
    expect(glassPopup(true)?.borderRadius).toBe(12)
  })

  it("gives a popup a hairline and one soft shadow", () => {
    const edge = String(glassPopup(true)?.boxShadow)
    expect(edge).toContain("0 0 0 0.5px")
    expect(edge).toContain("0 6px 20px")
  })

  it("keeps every built-in theme's tint below a flat fill", () => {
    for (const theme of themes) {
      const vars = themeFile(theme.vars as Vars, theme.appearance).cssVars.theme as Vars
      for (const name of ["glass-control", "glass-popup"]) {
        const percent = Number(/(\d+(?:\.\d+)?)%/.exec(vars[name])?.[1])
        expect([theme.id, name, percent <= 80]).toEqual([theme.id, name, true])
      }
    }
  })
})
