import {
  cleanup,
  Clipboard,
  computed,
  nativeComponent,
  Scroll,
  signal,
  Text,
  untracked,
  View,
  type ViewRef,
} from "nsh"

import { draftCardOpen } from "@/features/compose/draft"
import { displayedEvents } from "@/features/event-drag/drag"
import { pressEventAt } from "@/features/event-editor/popover"

import { Button } from "@/ui/button"
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog"
import { appliedTheme, typography } from "@/ui/theme"

import type { ExternalView } from "@/api"
import type { DateRange } from "@/models/date-range"
import { logger } from "@/platform/logger"
import { toast } from "@/platform/toast"
import {
  PLUGIN_API,
  type PluginRequest,
  type WireContext,
  type WireEvents,
  type WireNavigate,
  type WireTheme,
} from "@/sdk/protocol"
import { activeDate, calendars, navigateToDate, onNavigate, visibleSlugs } from "@/stores/calendar"
import { currentDay, viewerTzid } from "@/stores/clock"
import { holdRange } from "@/stores/events"
import { extraTimeZones, firstDayOfWeek, showWeekNumbers, timeFormat } from "@/stores/settings"

import { pluginSession, savePluginSession } from "./plugin-views"
import {
  eventsInRange,
  parsePluginCopyText,
  parsePluginDate,
  parsePluginHoldRange,
  parsePluginOpenEvent,
  parsePluginSessionValue,
  toWireCalendar,
} from "./plugin-wire"

type HostProps = {
  source: { bundle: string; pluginId: string }
  theme: WireTheme | null
  context: WireContext
  events: WireEvents | null
  navigate: WireNavigate | null
}

// `native/src/plugins/view_host.rs` runs the plugin's bundle in its own engine.
const PluginHost = nativeComponent<HostProps, { request: PluginRequest }>("rencal.plugin-view", {
  props: ["source", "theme", "context", "events", "navigate"],
  events: ["request"],
})

/** A view plugin's NSH bundle, fed renCal's state and heard for what it asks. */
export function PluginView(props: { view: ExternalView & { bundle: string } }) {
  let area: ViewRef | undefined
  const held = signal<DateRange | null>(null)
  let release: (() => void) | undefined
  cleanup(() => release?.())

  const navigation = signal<WireNavigate | null>(null)
  let version = 0
  cleanup(onNavigate((date) => navigation.set({ date: date.toString(), version: ++version })))

  const initialSession = pluginSession(props.view.id)
  const context = computed((): WireContext => {
    const visible = new Set(visibleSlugs())
    return {
      api: PLUGIN_API,
      initialSession,
      activeDate: activeDate().toString(),
      today: currentDay().toString(),
      viewerTzid: viewerTzid(),
      timeFormat: timeFormat(),
      firstDayOfWeek: firstDayOfWeek(),
      showWeekNumbers: showWeekNumbers(),
      extraTimeZones: extraTimeZones(),
      calendars: calendars().map((calendar) =>
        toWireCalendar(calendar, visible.has(calendar.slug)),
      ),
      dimmed: draftCardOpen(),
    }
  })

  const events = computed((): WireEvents | null => {
    const range = held()
    if (!range) return null
    return {
      start: range.start.toString(),
      end: range.end.toString(),
      events: eventsInRange(displayedEvents(), range, calendars()),
    }
  })

  // Keep the preview fixed until dismissed. A plugin must never replace the
  // text under a user's pointer or write to the clipboard on its own.
  const preview = signal<string | null>(null)
  async function copy() {
    const text = preview()
    if (text === null) return
    preview.set(null)
    try {
      const result = await Clipboard.writeText(text)
      if (result === "failed") toast.error("Couldn't copy text")
      else toast("Copied")
    } catch {
      toast.error("Couldn't copy text")
    }
  }

  async function request(message: PluginRequest) {
    switch (message.name) {
      case "requestCopy":
        if (preview() === null) preview.set(parsePluginCopyText(message.data))
        return
      case "saveSession":
        savePluginSession(props.view.id, parsePluginSessionValue(message.data))
        return
      case "goToDate":
        navigateToDate(parsePluginDate((message.data as { date?: unknown } | null)?.date))
        return
      case "holdRange": {
        const range = parsePluginHoldRange(message.data)
        release?.()
        release = range ? holdRange(range) : undefined
        held.set(range)
        return
      }
      case "openEvent": {
        const { key, bounds } = parsePluginOpenEvent(message.data)
        const visible = untracked(events)?.events.some(
          (event) => event.key === key && !event.transient,
        )
        if (!visible) return
        const origin = (await area?.measure())?.pagePosition ?? { x: 0, y: 0 }
        const { x, y, width, height } = bounds
        await pressEventAt(key, {
          origin: { x: origin.x + x, y: origin.y + y },
          size: { width, height },
        })
        return
      }
    }
  }

  return (
    <View ref={area} class="flex-1 min-h-0">
      <PluginHost
        class="flex-1"
        source={{ bundle: props.view.bundle, pluginId: props.view.pluginId }}
        theme={appliedTheme()}
        context={context()}
        events={events()}
        navigate={navigation()}
        onRequest={(message) => {
          request(message).catch((error: unknown) =>
            logger.error(`${props.view.id}: ${message.name} failed`, error),
          )
        }}
      />
      <Dialog
        open={preview() !== null}
        onOpenChange={(open) => {
          if (!open) preview.set(null)
        }}
      >
        <DialogHeader>
          <DialogTitle>Copy text from {props.view.name}?</DialogTitle>
        </DialogHeader>
        <Scroll class="max-h-64">
          <Text class={typography.body()}>{preview() ?? ""}</Text>
        </Scroll>
        <DialogFooter>
          <Button variant="secondary" label="Cancel" autoFocus onPress={() => preview.set(null)} />
          <Button label="Copy" onPress={() => void copy()} />
        </DialogFooter>
      </Dialog>
    </View>
  )
}
