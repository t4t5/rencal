import { Views, type ExternalView, type ExternalViewsSnapshot } from "rencal/native"

export type { ExternalView, ExternalViewsSnapshot }

/** Views contributed by installed plugins; `external-views-changed` reports later edits. */
export function listExternalViews(): Promise<ExternalViewsSnapshot> {
  return Views.listExternal()
}

export const views = {
  listExternal: listExternalViews,
} as const
