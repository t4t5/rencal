import tseslint from "typescript-eslint"

// Import boundaries, described in `app/AGENTS.md`. Rules do not merge, so every
// block restates the full list.
const parentImports = {
  group: ["../*"],
  message: "Use an absolute `@/` import; only `./Sibling` relative imports are allowed.",
}
const nativeBackend = {
  name: "rencal/native",
  message: "Call the backend through `@/api` (or `@/api/internal`) instead of `rencal/native`.",
}
const nativeTypesOnly = {
  ...nativeBackend,
  allowTypeImports: true,
  message: "Models may only import types from `rencal/native`.",
}
const apiImplementations = {
  group: ["@/api/*", "!@/api/internal"],
  message: "Use the public `@/api` entry point. Host orchestration may use `@/api/internal`.",
}
// Tests build events from the wire shapes.
const apiImplementationsInTests = {
  ...apiImplementations,
  group: [...apiImplementations.group, "!@/api/wire"],
}
const layers = (names, message) => ({
  group: names.flatMap((name) => [`@/${name}`, `@/${name}/**`]),
  message,
})
const shell = layers(["shell"], "The shell assembles views and features; they never import it.")

const restrictImports = ({ paths = [], patterns }) => ({
  "@typescript-eslint/no-restricted-imports": [
    "error",
    { paths, patterns: [parentImports, ...patterns] },
  ],
})

const APP_LAYERS = ["shell", "views", "features", "stores", "dev"]
const modelsBoundary = layers(
  [...APP_LAYERS, "ui", "themes", "icons", "api"],
  "Models stay independent of the UI, app state and the app API.",
)

export default tseslint.config(
  {
    ignores: ["app/.nsh/**", "app/native/**", "app/target/**"],
  },
  {
    files: ["app/**/*.{ts,tsx}"],
    extends: [tseslint.configs.base],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      ...restrictImports({ paths: [nativeBackend], patterns: [apiImplementations, shell] }),
    },
  },
  {
    files: ["app/App.tsx", "app/shell/**"],
    rules: restrictImports({ paths: [nativeBackend], patterns: [apiImplementations] }),
  },
  {
    files: ["app/stores/**"],
    rules: restrictImports({
      paths: [nativeBackend],
      patterns: [
        apiImplementations,
        layers(
          ["shell", "views", "features", "ui", "dev"],
          "Shared stores never import what's built on them. State one feature owns belongs in it.",
        ),
      ],
    }),
  },
  {
    files: ["app/ui/**"],
    rules: restrictImports({
      paths: [nativeBackend],
      patterns: [
        apiImplementations,
        layers(APP_LAYERS, "Reusable controls take what they need as props, not from the app."),
      ],
    }),
  },
  {
    files: ["app/models/**"],
    rules: restrictImports({ paths: [nativeTypesOnly], patterns: [modelsBoundary] }),
  },
  {
    // The view SDK ships these, and its builder follows type-only imports too.
    files: ["app/models/event-time/**"],
    rules: restrictImports({ paths: [nativeBackend], patterns: [modelsBoundary] }),
  },
  {
    files: ["app/themes/**"],
    rules: restrictImports({
      paths: [
        nativeBackend,
        {
          name: "nsh",
          message: "Built-in themes are shared with the website and cannot import `nsh`.",
        },
      ],
      patterns: [
        {
          group: ["nsh/*", "@/*"],
          message: "Built-in themes stay pure data with no app or `nsh` imports.",
        },
      ],
    }),
  },
  {
    files: ["app/platform/**"],
    rules: restrictImports({
      paths: [nativeBackend],
      patterns: [
        layers(
          [...APP_LAYERS, "ui", "themes", "icons", "api", "models"],
          "Platform code sits under everything else in the app.",
        ),
      ],
    }),
  },
  {
    files: ["app/api/**"],
    rules: restrictImports({
      patterns: [
        layers([...APP_LAYERS, "ui", "themes", "icons"], "The API knows only models and platform."),
      ],
    }),
  },
  {
    files: ["app/**/*.test.{ts,tsx}"],
    rules: restrictImports({ patterns: [apiImplementationsInTests] }),
  },
)
