// Modules the React SDK 0.4.0 leaves out of plugin bundles for Tauri to provide.
export const SHARED_MODULE_IDS = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  "@js-temporal/polyfill",
  "@rencomputer/rencal-sdk",
] as const

export type SharedModuleId = (typeof SHARED_MODULE_IDS)[number]
