import { computed, signal, Text, View } from "nsh"
import { Button as BaseButton } from "nsh/base"

import { ErrorText, SettingsContent } from "@/components/settings/SettingsContent"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"

import { getErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"

import { typography } from "@/themes"

import { PluginBadges } from "./PluginBadge"
import { PluginSheet } from "./PluginSheet"
import {
  mergePlugins,
  pluginCount,
  pluginOwner,
  type PluginListItem,
  type PluginSelection,
  type PluginSort,
  resolveSelection,
  visiblePlugins,
} from "./plugin-list"
import { PluginData } from "./plugin-updates"

const SORTS = [
  { value: "stars", title: "Most starred" },
  { value: "latest", title: "Latest" },
]

export function PluginsPage() {
  const { installed, catalog } = PluginData()!
  const listError = () =>
    installed.error()
      ? getErrorMessage(installed.error(), "Failed to load installed plugins")
      : null
  const catalogError = () =>
    catalog.error()
      ? getErrorMessage(catalog.error(), "Failed to load plugin catalog")
      : catalog()?.error
  const search = signal("")
  const sort = signal<PluginSort>("stars")
  const installedOnly = signal(false)
  const selection = signal<PluginSelection | null>(null)

  const plugins = computed(() => {
    const list = installed()
    return list ? mergePlugins(list, catalog() ?? null) : []
  })
  const visible = computed(() => visiblePlugins(plugins(), search(), installedOnly(), sort()))
  const selected = () => {
    const current = selection()
    return current && resolveSelection(plugins(), current)
  }
  const emptyMessage = () => {
    if (search()) return "No plugins match your search."
    return installedOnly() ? "No plugins installed yet." : "No plugins listed yet."
  }

  return (
    <View class="min-w-0 flex-1">
      <View class="shrink-0 gap-3 border-b border-border p-4">
        <View class="flex-row items-center gap-2">
          <Input
            variant="default"
            class="flex-1"
            accessibilityLabel="Search plugins"
            placeholder="Search plugins…"
            value={search()}
            onChange={({ value }) => search.set(value)}
          />
          <Select
            variant="default"
            class="w-36"
            items={SORTS}
            value={sort()}
            onChange={(value) => sort.set(value as PluginSort)}
          />
        </View>
        <View class="flex-row items-center justify-between gap-4">
          <If when={installed()}>
            <Text class={cn(typography.body(), "text-muted-foreground tabular-nums")}>
              {pluginCount(visible().length, plugins().length)}
            </Text>
          </If>
          <Checkbox checked={installedOnly()} onChange={(value) => installedOnly.set(value)}>
            <Text class={typography.body()}>Installed only</Text>
          </Checkbox>
        </View>
      </View>
      <SettingsContent contentClass="min-w-0 gap-3">
        <If when={listError()}>
          <View class="flex-row items-center gap-2">
            <ErrorText message={listError()} />
            <Button variant="ghost" label="Retry" onPress={installed.refetch} />
          </View>
        </If>
        <Each of={installed()?.errors ?? []}>{(error) => <ErrorText message={error()} />}</Each>
        <If when={catalogError()}>
          <View class="flex-row items-center gap-2">
            <ErrorText message={catalogError()} />
            <Button
              variant="ghost"
              label="Retry"
              disabled={catalog.loading()}
              onPress={catalog.refetch}
            />
          </View>
        </If>
        <If when={!installed() && !listError()}>
          <Text class={cn(typography.body(), "text-muted-foreground")}>Loading plugins…</Text>
        </If>
        <If when={installed() && catalog() && !catalogError() && visible().length === 0}>
          <Text class={cn(typography.body(), "text-muted-foreground")}>{emptyMessage()}</Text>
        </If>
        <If when={visible().length > 0}>
          <View class="grid grid-cols-2 gap-3">
            <Each of={visible()} key={(plugin) => plugin.id}>
              {(plugin) => (
                <PluginCard
                  plugin={plugin()}
                  onSelect={() => selection.set({ id: plugin().id, repo: plugin().repo })}
                />
              )}
            </Each>
          </View>
        </If>
      </SettingsContent>
      <If when={selected()}>
        {(plugin) => (
          <PluginSheet
            plugin={plugin()}
            onClose={() => selection.set(null)}
            onChanged={() => {
              selection.set(null)
              installed.refetch()
            }}
          />
        )}
      </If>
    </View>
  )
}

function PluginCard(props: { plugin: PluginListItem; onSelect: () => void }) {
  return (
    <BaseButton
      onPress={props.onSelect}
      class="min-w-0 gap-3 rounded-(--radius-lg) border border-border p-4 hover:border-muted-foreground"
    >
      <Text class={cn(typography.section(), "truncate")}>{props.plugin.name}</Text>
      <PluginBadges plugin={props.plugin} />
      <If when={props.plugin.description}>
        <Text class={cn(typography.body(), "line-clamp-2 text-muted-foreground")}>
          {props.plugin.description}
        </Text>
      </If>
      <Text class={cn(typography.caption(), "truncate text-muted-foreground")}>
        by {pluginOwner(props.plugin)}
      </Text>
      <If when={props.plugin.installed?.error}>
        <Text class={cn(typography.caption(), "line-clamp-2 text-destructive")}>
          {props.plugin.installed?.error}
        </Text>
      </If>
    </BaseButton>
  )
}
