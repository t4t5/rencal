---
name: add-icon
description: Add an SVG icon to the native renCal app.
---

# App icons

Save the supplied SVG under `app/icons/svg/` with a short kebab-case name. Preserve the viewBox, paths and transparency. Follow the existing monochrome SVGs for icons that inherit the text color.

Import the asset in `app/icons/index.tsx` and export a PascalCase component using the existing `icon` helper, for example `export const ArrowRightIcon = icon(arrowRightIconSvg)`. Use it from `@/icons`. Multicolor provider logos follow `app/icons/providers/index.tsx` instead.

Run `just check` after wiring the icon into its caller.
