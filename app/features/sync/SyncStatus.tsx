import { Text, token, View } from "nsh"

import { CloudCheckIcon, CloudIcon, CloudOffIcon, CloudWarningIcon, SyncIcon } from "@/icons"
import { Button } from "@/ui/button"
import { cn } from "@/ui/cn"
import { typography } from "@/ui/theme"
import { Tooltip } from "@/ui/tooltip"

import type { SyncFailure, SyncPreview } from "@/api"
import { calendarOf } from "@/stores/calendar"
import { autoSyncEnabled } from "@/stores/settings"

import { isOnline, pendingPreviews, syncError, syncFailures, syncNow, syncStatus } from "./sync"

type Shown = "offline" | "error" | "syncing" | "checking" | "pending" | "synced"

const shown = (pending: number): Shown => {
  if (!isOnline()) return "offline"
  if (syncError() || syncFailures().length > 0) return "error"
  if (syncStatus() === "syncing") return "syncing"
  if (syncStatus() === "checking") return "checking"
  return pending ? "pending" : "synced"
}

const changesOf = (preview: SyncPreview) =>
  [
    preview.toPullCount > 0 && `${preview.toPullCount} to pull`,
    preview.toPushCount > 0 && `${preview.toPushCount} to push`,
  ]
    .filter(Boolean)
    .join(", ")

function ChangesPreview() {
  return (
    <View class="gap-1">
      <Text class={cn(typography.caption(), "font-medium text-tooltip-foreground")}>
        Click to sync
      </Text>
      <Each of={pendingPreviews()} key={(preview) => preview.calendarSlug}>
        {(preview) => (
          <Text class={cn(typography.caption(), "text-muted-foreground")}>
            {calendarName(preview().calendarSlug)}: {changesOf(preview())}
          </Text>
        )}
      </Each>
    </View>
  )
}

const calendarName = (slug: string) => calendarOf(slug)?.name ?? slug

const failureText = (failure: SyncFailure) =>
  `${failure.calendarSlug == null ? "Unknown calendar" : calendarName(failure.calendarSlug)}: ${failure.error.message}`

function SyncFailures() {
  return (
    <View class="gap-1">
      <If when={syncError() !== null}>{hintText(syncError())}</If>
      <Each of={syncFailures()} key="index">
        {(failure) => (
          <Text class={cn(typography.caption(), "text-tooltip-foreground")}>
            {failureText(failure())}
          </Text>
        )}
      </Each>
    </View>
  )
}

const hintText = (text: string | null) => (
  <Text class={cn(typography.caption(), "text-tooltip-foreground")}>{text}</Text>
)

export function SyncStatus(props: { hideWhenSynced?: boolean }) {
  const pendingCount = () =>
    pendingPreviews().reduce((sum, p) => sum + p.toPushCount + p.toPullCount, 0)
  const state = () => shown(pendingCount())

  return (
    <View
      class={cn(props.hideWhenSynced && state() === "synced" && "hidden")}
      tooltip={
        <Tooltip placement="bottom" class="max-w-64">
          <If when={state() === "pending" && !autoSyncEnabled()}>
            <ChangesPreview />
          </If>
          <If when={state() === "error"}>
            <View class="gap-2">
              <SyncFailures />
              <If when={pendingCount() > 0 && !autoSyncEnabled()}>
                <ChangesPreview />
              </If>
            </View>
          </If>
          <If when={state() !== "pending" && state() !== "error"}>
            {hintText(
              {
                offline: "No internet connection",
                error: null,
                syncing: "Syncing...",
                checking: "Checking for changes...",
                synced: "Up-to-date",
                pending: null,
              }[state()],
            )}
          </If>
        </Tooltip>
      }
    >
      <Button
        variant="ghost"
        size="icon"
        // A status, not a toolbar button: no surface, just the cloud, which still syncs on a click.
        class="hover:bg-transparent hover:opacity-70 active:opacity-50"
        accessibilityLabel="Sync"
        onPress={() => void syncNow()}
      >
        <If when={state() === "offline"}>
          <CloudOffIcon class="size-4" color={token("destructive")} />
        </If>
        <If when={state() === "error"}>
          <CloudWarningIcon class="size-4" color={token("warning")} />
        </If>
        <If when={state() === "syncing"}>
          <SyncIcon class="size-4 animate-spin" color={token("muted-foreground")} />
        </If>
        <If when={state() === "checking"}>
          <CloudIcon class="size-5 animate-pulse" color={token("muted-foreground")} />
        </If>
        <If when={state() === "pending"}>
          <CloudIcon class="size-5" color={token("muted-foreground")} />
        </If>
        <If when={state() === "synced"}>
          <CloudCheckIcon class="size-5" color={token("muted-foreground")} />
        </If>
        <If when={pendingCount() > 0 && !autoSyncEnabled()}>
          <View class="absolute -right-0.5 -top-0.5 h-[14px] min-w-[14px] items-center justify-center rounded-full bg-primary px-[3px]">
            <Text class={cn(typography.micro(), "font-medium text-primary-foreground")}>
              {pendingCount()}
            </Text>
          </View>
        </If>
      </Button>
    </View>
  )
}
