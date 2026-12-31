import { describe, expect, test as it } from "nsh/test"

import { parseThemeCss } from "./external"

describe("parseThemeCss", () => {
  it("takes custom properties, and counts the rules it has to drop", () => {
    const { vars, selectors } = parseThemeCss(`
      /* @name Theme { not a rule } */
      --background: #282a36;
      --shadow:
        0 0 0 1px red,
        0 1px 2px black;
      color: red;

      [data-slot="tabs-list"] {
        gap: 6px;
        & > a { --nested: 1px; }
      }
      --radius: 4px
    `)
    expect(vars).toEqual({
      background: "#282a36",
      shadow: "0 0 0 1px red, 0 1px 2px black",
      radius: "4px",
    })
    expect(selectors).toBe(1)
  })
})
