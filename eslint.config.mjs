import tseslint from "typescript-eslint"

// Import boundaries. Rules do not merge, so every block restates the full list.
const parentImports = {
  group: ["../*"],
  message: "Use an absolute `@/` import; only `./Sibling` relative imports are allowed.",
}
const rpcProxy = {
  name: "@/rpc",
  message: "Call the `rencal` client from `@/lib/api` instead of the raw RPC proxy.",
}
const generatedTypes = {
  group: ["@/rpc/*"],
  message:
    "Use supported types from `@/lib/api`; generated RPC types stay in the boundary modules.",
}
const nativeEvents = {
  group: ["@tauri-apps/api/event"],
  message: "Use `api.notifications` from `@/lib/api` for app notifications.",
}
const pluginHost = {
  group: ["@/*", "!@/sdk", "@tauri-apps/*"],
  message: "Plugins reach the host only through `@/sdk`.",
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

// Built-in plugins are written against the same API as third-party ones.
const plugins = ["src/views/builtin/**"]
// The transport and the app API facade may use the generated proxy directly.
const rpcBoundary = ["src/rpc/**", "src/lib/api/**"]
// Pure conversion modules translate generated types into app types.
const rpcTypeConverters = [
  "src/lib/cal-events.ts",
  "src/lib/cal-events.test.ts",
  "src/lib/conference.ts",
  "src/lib/event-time/rpc.ts",
]
// Only the notification adapter and its tests touch Tauri's event bus.
const appEventTransport = [
  "src/lib/api/notifications.ts",
  "src/lib/api/notifications.test.ts",
  "src/lib/api/notifications.transport.test.ts",
]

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
    ignores: [
      "dist/**",
      "src-tauri/**",
      "website/**",
      "src/rpc/bindings.ts",
      "src/rpc/events.generated.ts",
      "app/.nsh/**",
      "app/native/**",
      "app/target/**",
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [tseslint.configs.base],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      ...restrictImports({
        paths: [rpcProxy],
        patterns: [parentImports, generatedTypes, nativeEvents, apiImplementations],
      }),
    },
  },
  {
    files: rpcTypeConverters,
    rules: restrictImports({ paths: [rpcProxy], patterns: [parentImports, nativeEvents] }),
  },
  {
    files: rpcBoundary,
    rules: restrictImports({ patterns: [parentImports, nativeEvents] }),
  },
  {
    files: appEventTransport,
    rules: restrictImports({ patterns: [parentImports] }),
  },
  {
    files: plugins,
    rules: restrictImports({ patterns: [parentImports, pluginHost] }),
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
