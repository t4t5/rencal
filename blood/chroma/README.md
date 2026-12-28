# Chroma

Pure Blood color utilities for sRGB. Add `Dep { name: "chroma", caps: [] }` to a workspace package. Parse six-digit CSS hex with `chroma.rgb`, use `chroma.tone` to multiply OKLab chroma and limit lightness, mix with `chroma.mix(a, b, weightOfA)` in encoded sRGB, then call `chroma.hex`. Channels remain unclipped until output so blending preserves hues that extend beyond sRGB. Invalid input resolves to black.
