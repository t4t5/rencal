import { computed, signal, Text, View } from "nsh"
import { Button as BaseButton } from "nsh/base"

import { SettingsContent, SettingsRow, SettingsSection } from "@/features/settings/SettingsContent"
import {
  externalThemeErrors,
  onOmarchy,
  setThemeMode,
  setThemeSlot,
  themeDescriptors,
  themeSettings,
  themeVars,
  undrawnSelectors,
} from "@/features/theming/controller"
import type { ThemeDescriptor } from "@/features/theming/registry"
import { type ThemeSlot, themesFor } from "@/features/theming/theme-settings"

import { cn } from "@/ui/cn"
import { Segmented } from "@/ui/segmented"
import { type Appearance, themeColors, typography } from "@/ui/theme"

import type { ThemeMode } from "@/api"

import { PreviewWindow } from "./PreviewWindow"

const MODES: { value: ThemeMode; title: string }[] = [
  { value: "single", title: "Single theme" },
  { value: "system", title: "Sync with system" },
]

const SLOTS: { value: Appearance; title: string }[] = [
  { value: "dark", title: "Dark mode" },
  { value: "light", title: "Light mode" },
]

export function ThemesPage() {
  const syncsWithSystem = () => themeSettings().mode === "system"

  // Which of the pair the grid edits while syncing; browsing never changes the theme.
  const pairSlot = signal<Appearance>("dark")
  const slot = (): ThemeSlot => (syncsWithSystem() ? pairSlot() : "single")

  // Independent of the selection, so picking a theme never reshuffles the grid.
  const slotThemes = computed(() => themesFor(slot(), themeDescriptors()))

  return (
    <SettingsContent>
      <SettingsSection title="Appearance">
        <SettingsRow
          label="Theme mode"
          description={
            syncsWithSystem() && onOmarchy() ? "renCal follows your Omarchy theme." : undefined
          }
        >
          <Segmented
            items={MODES}
            value={themeSettings().mode}
            onChange={(mode) => setThemeMode(mode)}
          />
        </SettingsRow>
        <If when={syncsWithSystem() && !onOmarchy()}>
          <SettingsRow
            label="Choosing for"
            description="The theme to use in each system appearance."
          >
            <Segmented items={SLOTS} value={pairSlot()} onChange={(next) => pairSlot.set(next)} />
          </SettingsRow>
        </If>
      </SettingsSection>
      <If when={!(syncsWithSystem() && onOmarchy())}>
        <SettingsSection title="Themes">
          <View class="p-4">
            <ThemeGrid
              themes={slotThemes()}
              selected={themeSettings()[slot()]}
              onSelect={(id) => setThemeSlot(slot(), id)}
            />
          </View>
        </SettingsSection>
      </If>
      <If when={externalThemeErrors().length > 0}>
        <View class="gap-1">
          <Each of={externalThemeErrors()} key={(error) => error.package}>
            {(error) => (
              <Text class={cn(typography.body(), "text-destructive")}>
                {error().package}: {error().message}
              </Text>
            )}
          </Each>
        </View>
      </If>
    </SettingsContent>
  )
}

function ThemeGrid(props: {
  themes: readonly ThemeDescriptor[]
  selected: string
  onSelect: (id: string) => void
}) {
  return (
    <View class="grid max-w-[640px] grid-cols-3 gap-x-3 gap-y-4">
      <Each of={props.themes} key={(theme) => theme.id}>
        {(theme) => (
          <ThemeTile
            theme={theme()}
            selected={theme().id === props.selected}
            onSelect={() => props.onSelect(theme().id)}
          />
        )}
      </Each>
    </View>
  )
}

function ThemeTile(props: { theme: ThemeDescriptor; selected: boolean; onSelect: () => void }) {
  const colors = computed(async () =>
    themeColors(themeVars(props.theme.id), props.theme.appearance),
  )
  return (
    <BaseButton
      accessibilityLabel={props.theme.name}
      onPress={props.onSelect}
      class="group min-w-0"
    >
      <View
        class={cn(
          "h-28 overflow-hidden rounded-(--radius-lg) border",
          props.selected
            ? "border-primary ring-1 ring-primary"
            : "border-border group-hover:border-muted-foreground",
        )}
      >
        <If when={colors()}>{(palette) => <PreviewWindow palette={palette()} />}</If>
      </View>
      <Text
        class={cn(
          typography.body(),
          "truncate pt-2 text-center",
          props.selected ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
        )}
      >
        {props.theme.name}
      </Text>
      <If when={undrawnSelectors(props.theme.id) > 0}>
        <Text class={cn(typography.caption(), "text-center text-muted-foreground")}>
          Colors only on this build
        </Text>
      </If>
    </BaseButton>
  )
}
