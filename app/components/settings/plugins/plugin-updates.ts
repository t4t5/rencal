import { cleanup, computed, context, resource } from "nsh"

import { api } from "@/lib/api"

/** One snapshot for the sidebar badge and the Plugins page, owned by the Settings window. */
export function createPluginData() {
  const catalog = resource(api.plugins.catalog)
  // Show local plugins immediately. The backend checks for updates against
  // the latest catalog, so read the list again when that arrives.
  const installed = computed(async () => {
    catalog()
    return api.plugins.list()
  })
  const changes = api.notifications.listen("external-themes-changed", installed.refetch)
  cleanup(() => changes.unlisten())
  const updateCount = computed(
    () => installed()?.plugins.filter((plugin) => plugin.updateVersion).length ?? 0,
  )
  return { catalog, installed, updateCount }
}

export const PluginData = context<ReturnType<typeof createPluginData> | null>(null)
