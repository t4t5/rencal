"""Compile the shared palette tokens to immutable Blood values at build time."""
import json
import re
from pathlib import Path

app = Path(__file__).resolve().parent.parent / "app"
base = json.loads((app / "theme.json").read_text())["cssVars"]["theme"]
# Keep existing numeric preference IDs stable.
order = ["ren", "ren-light", "tokyonight", "nord", "catpuccin-latte", None,
         "classic", "electric-blue", "minimal"]


def palette(name):
    theme = json.loads((app / "themes" / f"{name or 'ren'}.json").read_text())
    tokens = {**base, **theme["vars"]}

    def color(key):
        value = tokens[key]
        if value == "white":
            return "#ffffff"
        if match := re.fullmatch(r"var\(--([\w-]+)\)", value):
            return color(match[1])
        if match := re.fullmatch(r"color-mix\(in srgb, var\(--([\w-]+)\) (\d+)%, transparent\)", value):
            return color(match[1]) + f"{round(int(match[2])*2.55):02x}"
        assert re.fullmatch("#[0-9a-fA-F]{6}", value), (key, value)
        return value

    keys = dict(bg="background", fg="foreground", muted="muted-foreground", line="border",
                surface="surface-tint", today="today", brand="brand", primary="primary",
                on_primary="primary-foreground", on_today="today-foreground", selected="selected",
                danger="destructive")
    args = [f'{k}:"{color(v)}"' for k, v in keys.items()]
    step = int(tokens.get("surface-tint-step", "5%").strip("%"))
    args.append(f'soft:"{color("surface-tint")}{round(step*2.55):02x}"')
    args.append(f'radius:{round(float(tokens["radius"].removesuffix("px")))}')
    if theme["appearance"] == "light":
        args.append("light:true")
    if tokens["font-button"] == "var(--font-sans)":
        args.append("sans:true")
    return theme["name"] if name else "Omarchy", "Palette { " + ", ".join(args) + " }"


names, palettes = zip(*(palette(name) for name in order))
print("namespace rencal")
print(f"const THEMES: [str;{len(names)}] = {json.dumps(names)}")
print("fn builtin(index:u64) -> Palette {\n    match index {")
for i in range(1, len(names)):
    print(f"        {i} => {palettes[i]},")
print(f"        _ => {palettes[0]}\n    }}\n}}")
