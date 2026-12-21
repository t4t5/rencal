import { computed, signal } from "nsh"

import { PluginView } from "@/features/plugin-views/PluginView"
import { pluginViews, supportsPluginViews } from "@/features/plugin-views/plugin-views"
import { BUILTIN_VIEWS, DEFAULT_VIEW, type ViewDescriptor } from "@/views/manifest"

import { localStorage } from "@/platform/local-storage"

const VIEW_KEY = "calendarView"
const selectedId = signal(DEFAULT_VIEW.id)

/** The built-in views, then installed plugins' (`<plugin-id>/<view-id>`) that this renCal runs. */
export const views = computed((): readonly ViewDescriptor[] => [
  ...BUILTIN_VIEWS,
  ...pluginViews().flatMap((view) => {
    const bundle = view.bundle
    if (!supportsPluginViews || !bundle) return []
    return [
      {
        id: view.id,
        name: view.name,
        source: "features/plugin-views/PluginView.tsx",
        component: () => <PluginView view={{ ...view, bundle }} />,
      },
    ]
  }),
])

// Keep the saved id while its plugin is missing so the view can return on reload.
export const activeView = computed(
  () => views().find((view) => view.id === selectedId()) ?? DEFAULT_VIEW,
)

export function setCalendarView(id: string) {
  selectedId.set(id)
  localStorage.setItem(VIEW_KEY, id)
}

export function loadCalendarView() {
  selectedId.set(localStorage.getItem(VIEW_KEY) ?? DEFAULT_VIEW.id)
}
