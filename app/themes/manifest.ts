import catpuccinLatte from "./catpuccin-latte.json"
import classic from "./classic.json"
import electricBlue from "./electric-blue.json"
import minimal from "./minimal.json"
import nord from "./nord.json"
import renLight from "./ren-light.json"
import ren from "./ren.json"
import tokyonight from "./tokyonight.json"

// Display order for both renCal and the website. Omarchy follows the desktop.
const builtins = {
  ren,
  "ren-light": renLight,
  "catpuccin-latte": catpuccinLatte,
  tokyonight,
  classic,
  nord,
  "electric-blue": electricBlue,
  minimal,
}

export const themes = Object.entries(builtins).map(([id, { name, appearance, vars }]) => {
  if (appearance !== "light" && appearance !== "dark") {
    throw new Error(`Invalid appearance in ${id}.json`)
  }
  return { id, name, appearance, vars } as const
})
