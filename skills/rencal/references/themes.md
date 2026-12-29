# Theme plugins

Create `rencal-plugin.toml` and a CSS file at the repository root:

```toml
id = "alice.dusk"
name = "Dusk"
description = "A quiet dark theme for renCal"
min_rencal_version = "0.8.0"

[[contributes.themes]]
id = "dark"
name = "Dusk Dark"
css = "theme.css"
appearance = "dark"
```

`theme.css` contains CSS custom property declarations, without a selector:

```css
--background: #0f0f0f;
--foreground: #eaeaea;
--primary: #7c3aed;
--primary-foreground: #ffffff;
--surface-tint: #ffffff;
```

Text is drawn in roles, each with a size and line height a theme can set: `--text-body`, `--text-body-lg`, `--text-caption`, `--text-micro`, `--text-section`, `--text-title`, `--text-display`, `--text-button`, `--text-button-sm`, `--text-numerical`, `--text-numerical-sm` and `--text-numerical-lg`, each with a `--line-height` twin (`--text-body--line-height`). Unset, a role follows the Tailwind scale (`--text-body` is `--text-sm`, `--text-caption` is `--text-xs`), and titles follow `--text-heading`. Headings, buttons and numbers take their font, case and weight from `--font-heading`, `--text-heading--transform` and `--text-heading--font-weight` (likewise `button` and `numerical`).

Month and week headings use the numerical font. Size weekday names and dates separately with `--text-weekday` and `--text-day-number`. Both take `--line-height` and `--font-weight` suffixes. Set `--text-weekday--transform: none` to keep the original case.

NSH reads top-level tokens and skips nested CSS rules. The following tokens accept CSS `box-shadow` values, including multiple inset shadows. Omit them to keep the app’s defaults.

| Token                                       | Where it applies                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `--button-shadow`, `--button-shadow-active` | Buttons at rest and while pressed                                                               |
| `--control-shadow`                          | Fields, selects and unchecked boxes. Set their fill with `--control`.                           |
| `--toolbar-shadow`, `--card-shadow`         | Main toolbar and cards, including the mini calendar                                             |
| `--panel-shadow`                            | Main view, agenda and mini calendar grid. Use `--panel-padding` to leave room inside the frame. |
| `--popover-shadow`                          | Replaces the default border and shadow on menus, popovers and dialogs                           |
| `--weekday-shadow`, `--month-day-shadow`    | Replace the month grid’s weekday rule and cell dividers                                         |
| `--month-day-selected-shadow`               | Overrides the regular cell shadow on the selected day                                           |

Set `--day-selected` and `--day-selected-foreground` to colour a whole month cell or week column independently of `--selected` and `--selected-foreground`. Weekday names use `--weekday-foreground`. In week view, `--weekday-selected` adds a tint over the selected column’s heading. Its weekday name uses `--weekday-selected-foreground` and its date uses `--selected-foreground` unless it’s today.

In the sidebar, `--sidebar-gap` sets the space around the mini calendar and agenda. `--minical-gap` sets the space above and below the month title. Adjust the rows with `--minical-day-height` and the event dots with `--minical-dot-size` (zero hides them).

renCal derives most surface and border colours from these values. The [theme builder](https://rencal.org/theme-builder/) can generate CSS. Add a second `[[contributes.themes]]` entry with `appearance = "light"` when the user wants a matching light theme. Each theme ID must be unique within the plugin and use lowercase letters, digits, or hyphens. CSS paths must be relative `.css` files in the checkout.

Fonts are optional and shared by all themes in the package. Declare each WOFF2 face with `[[contributes.fonts]]`, `family`, and `file`; optional `weight` defaults to 400 and `style` to `normal`. Use a fallback font in the CSS.

A theme plugin can ship from the default branch without a release. If it has a stable release, renCal uses the latest release instead.
