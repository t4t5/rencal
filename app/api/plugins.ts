import {
  DeepLinks,
  Plugins,
  type ContributionKind,
  type InstalledPlugin,
  type InstalledPlugins,
  type PluginCatalog,
  type PluginCatalogEntry,
  type PluginInspection,
  type PluginInstallLink,
} from "rencal/native"

export type {
  ContributionKind,
  InstalledPlugin,
  InstalledPlugins,
  PluginCatalog,
  PluginCatalogEntry,
  PluginInspection,
  PluginInstallLink,
}

/** Install or update a package from its latest release or default branch. */
export function installPlugin(repo: string): Promise<PluginInspection> {
  return Plugins.install(repo)
}

export function uninstallPlugin(id: string): Promise<void> {
  return Plugins.uninstall(id)
}

export const plugins = {
  list: (): Promise<InstalledPlugins> => Plugins.list(),
  catalog: (): Promise<PluginCatalog> => Plugins.catalog(),
  takePendingInstall: (): Promise<PluginInstallLink | null> => DeepLinks.takePendingPluginInstall(),
  install: installPlugin,
  uninstall: uninstallPlugin,
} as const
