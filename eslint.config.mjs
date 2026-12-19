import tseslint from "typescript-eslint"

// Import boundaries. Rules do not merge, so every block restates the full list.
const parentImports = {
  group: ["../*"],
  message: "Use an absolute `@/` import; only `./Sibling` relative imports are allowed.",
}
const nativeBackend = {
  name: "rencal/native",
  message:
    "Call the backend through `@/lib/api` (or `@/lib/api/internal`) instead of `rencal/native`.",
}
const apiImplementations = {
  group: ["@/lib/api/*", "!@/lib/api/internal"],
  message:
    "Use the public `@/lib/api` entry point. Host orchestration may use `@/lib/api/internal`.",
}

// NSH backend boundary: only `app/lib/api/` and pure wire converters touch `rencal/native`.
const nshApiBoundary = ["app/lib/api/**"]
const nshWireConverters = [
  "app/lib/cal-events.ts",
  "app/lib/conference.ts",
  "app/lib/event-time/rpc.ts",
]

const restrictImports = ({ paths = [], patterns }) => ({
  "no-restricted-imports": ["error", { paths, patterns }],
})

export default tseslint.config(
  {
    ignores: ["app/.nsh/**", "app/native/**", "app/target/**"],
  },
  {
    files: ["app/**/*.{ts,tsx}"],
    extends: [tseslint.configs.base],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      ...restrictImports({
        paths: [nativeBackend],
        patterns: [parentImports, apiImplementations],
      }),
    },
  },
  {
    files: nshWireConverters,
    rules: restrictImports({ patterns: [parentImports, apiImplementations] }),
  },
  {
    files: nshApiBoundary,
    rules: restrictImports({ patterns: [parentImports] }),
  },
  {
    files: ["app/**/*.test.{ts,tsx}"],
    rules: restrictImports({ patterns: [parentImports, apiImplementations] }),
  },
)
