import type {
  ContributionKind,
  ExternalView,
  InstalledPlugin,
  InstalledPlugins,
  PluginCatalog,
} from "@/lib/api"

export type PluginListItem = {
  id: string
  name: string
  repo: string | null
  version: string | null
  description: string | null
  previewUrl: string | null
  contributions: ContributionKind[]
  stars: number
  releasedAt: string | null
  /** In the renCal catalog. */
  listed: boolean
  installed: InstalledPlugin | null
}

/** Deep links only know the repo, so a selection is resolved against the latest lists. */
export type PluginSelection = { id: string | null; repo: string | null }

export const CONTRIBUTION_LABELS = {
  theme: "Theme",
  provider: "Provider",
  view: "View",
} as const satisfies Record<ContributionKind, string>

export function pluginOwner(plugin: PluginListItem): string {
  return plugin.repo?.split("/")[0] ?? plugin.id.split(".")[0]
}

export function viewNotice(plugin: PluginListItem, views: ExternalView[], supported: boolean) {
  if (!plugin.contributions.includes("view")) return null
  if (!supported) return "Plugin views are currently available on Linux and macOS only."
  if (!plugin.installed) return "Views need an NSH build to appear in this version of renCal."
  const legacy = views.filter((view) => view.pluginId === plugin.id && !view.bundle)
  if (!legacy.length) return null
  return `Only a React build is installed for ${legacy.map((view) => view.name).join(", ")}. Update the plugin when an NSH build is available.`
}

export function isProvider(plugin: PluginListItem): boolean {
  return plugin.contributions.includes("provider")
}

/** Catalog entries enriched with their installed state, followed by local and unlisted plugins. */
export function mergePlugins(
  installed: InstalledPlugins,
  catalog: PluginCatalog | null,
): PluginListItem[] {
  const installedById = new Map(installed.plugins.map((plugin) => [plugin.id, plugin]))
  const catalogIds = new Set(catalog?.plugins.map((plugin) => plugin.id))
  return [
    ...(catalog?.plugins ?? []).map((entry) => {
      const plugin = installedById.get(entry.id)
      if (!plugin) {
        return {
          ...entry,
          version: catalogVersion(entry.tag),
          previewUrl: entry.previewUrl ?? null,
          contributions: entry.contributions ?? [],
          stars: entry.stars ?? 0,
          releasedAt: entry.releasedAt ?? null,
          listed: true,
          installed: null,
        }
      }
      return {
        ...plugin,
        repo: plugin.repo ?? null,
        version: plugin.version ?? null,
        description: entry.description ?? plugin.description ?? null,
        previewUrl: entry.previewUrl ?? plugin.previewUrl ?? null,
        contributions: entry.contributions ?? plugin.contributions,
        stars: entry.stars ?? 0,
        releasedAt: entry.releasedAt ?? null,
        listed: true,
        installed: plugin,
      }
    }),
    ...installed.plugins
      .filter((plugin) => !catalogIds.has(plugin.id))
      .map((plugin) => ({
        ...plugin,
        repo: plugin.repo ?? null,
        version: plugin.version ?? null,
        description: plugin.description ?? null,
        previewUrl: plugin.previewUrl ?? null,
        stars: 0,
        releasedAt: null,
        listed: false,
        installed: plugin,
      })),
  ] satisfies PluginListItem[]
}

export function resolveSelection(
  plugins: PluginListItem[],
  selection: PluginSelection,
): PluginListItem {
  const repo = selection.repo?.toLowerCase()
  const match = plugins.find((plugin) =>
    selection.id ? plugin.id === selection.id : plugin.repo?.toLowerCase() === repo,
  )
  if (match) return match
  const name = selection.repo?.split("/").at(-1) ?? selection.id ?? ""
  return {
    id: selection.id ?? name,
    name,
    repo: selection.repo,
    version: null,
    description: null,
    previewUrl: null,
    contributions: [],
    stars: 0,
    releasedAt: null,
    listed: false,
    installed: null,
  }
}

/** Releases show their tag; unreleased themes show a short commit. */
function catalogVersion(tag: string): string {
  return /^[0-9a-f]{40}$/.test(tag) ? tag.slice(0, 7) : tag
}

export type PluginSort = "stars" | "latest"

const hasUpdate = (plugin: PluginListItem) => Boolean(plugin.installed?.updateVersion)

/**
 * Updatable plugins sort first. Unlisted plugins have no stars or release
 * date, so they sort last; ties go by name.
 */
export function comparePlugins(
  left: PluginListItem,
  right: PluginListItem,
  sort: PluginSort,
): number {
  const byUpdate = Number(hasUpdate(right)) - Number(hasUpdate(left))
  if (byUpdate) return byUpdate
  const byKey =
    sort === "stars"
      ? right.stars - left.stars
      : (right.releasedAt ?? "").localeCompare(left.releasedAt ?? "")
  return byKey || left.name.localeCompare(right.name, undefined, { sensitivity: "base" })
}

export function visiblePlugins(
  plugins: PluginListItem[],
  search: string,
  installedOnly: boolean,
  sort: PluginSort,
): PluginListItem[] {
  const query = search.trim().toLowerCase()
  return plugins
    .filter(
      (plugin) =>
        (!installedOnly || plugin.installed) &&
        `${plugin.name} ${plugin.repo ?? ""} ${plugin.installed?.localDir ?? ""} ${plugin.description ?? ""} ${isProvider(plugin) ? "provider" : ""}`
          .toLowerCase()
          .includes(query),
    )
    .sort((left, right) => comparePlugins(left, right, sort))
}

export function pluginCount(visible: number, total: number): string {
  const noun = total === 1 ? "plugin" : "plugins"
  return visible === total
    ? `${total.toLocaleString()} ${noun}`
    : `${visible.toLocaleString()} of ${total.toLocaleString()} ${noun}`
}
