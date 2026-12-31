---
name: add-astro-icon
description: Turn a supplied SVG into an Astro icon component in website/src/icons/.
---

# Website icons

Save the SVG as `website/src/icons/<name>.astro` using a short kebab-case name. Use the brand name for logos and ask only if the name is ambiguous.

Follow [check.astro](../../../website/src/icons/check.astro) for the optional `class` prop and `class={className}` on the root SVG. Remove its fixed width and height so callers can set the size with Tailwind.

Preserve `xmlns`, `viewBox`, geometry and transparency. Use `currentColor` for monochrome strokes and fills. Keep `none`, intentional brand colors and IDs referenced by the SVG. Remove unused IDs, titles, descriptions and vendor metadata.

Write the component directly with a quoted heredoc. Skip checks unless requested.
