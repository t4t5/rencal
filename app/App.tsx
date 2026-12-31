import { mount, signal, Text, View } from "nsh"

import { dropFiles, startIcsImport } from "@/features/ics-import/ics-import"
import { startPluginViews } from "@/features/plugin-views/plugin-views"
import { GlobalShortcuts } from "@/features/shortcuts/GlobalShortcuts"
import { startSync } from "@/features/sync/sync"
import { startThemes } from "@/features/theming/controller"
import { startUpdates } from "@/features/update/update"
import { loadCalendarView } from "@/features/view-switching/views"
import { Main } from "@/shell/Main"
import { Overlays } from "@/shell/Overlays"
import { startDeepLinks } from "@/shell/deep-links"
import { Sidebar } from "@/shell/sidebar/Sidebar"
import { isWideWindow, startWindow } from "@/shell/window"

import { loadLocalStorage } from "@/platform/local-storage"
import { loadCalendars } from "@/stores/calendar"
import { startClock } from "@/stores/clock"
import { startEventStore } from "@/stores/events"
import { loadSettings } from "@/stores/settings"
import { loadSidebarState } from "@/stores/sidebar"

import "./fonts/GeistMono-Regular.ttf"

const ready = signal(false)
const failure = signal<string | null>(null)

async function start() {
  await loadLocalStorage()
  loadCalendarView()
  loadSidebarState()
  await loadSettings()
  await loadCalendars()
  await startThemes()
  await startPluginViews()
  startEventStore()
  startSync()
  startIcsImport()
  ready.set(true)
  startDeepLinks()
  startUpdates()
}

function App() {
  startClock()
  startWindow()
  start().catch((error: unknown) => failure.set(String(error)))
  return (
    <View class="flex-1 flex-row bg-background text-foreground" onFileDrop={dropFiles}>
      <If when={failure()}>
        <Text class="text-destructive p-4">{failure()}</Text>
      </If>
      <View class="absolute top-0 left-0 right-0 h-4" desktop={{ windowDrag: true }} />
      <If when={ready()}>
        <Sidebar />
        <If when={isWideWindow()}>
          <Main />
        </If>
        <Overlays />
        <GlobalShortcuts />
      </If>
    </View>
  )
}

mount(App)
