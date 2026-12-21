import { View } from "nsh"

import { AnnotateOverlay } from "@/dev/annotate/AnnotateOverlay"
import { annotateEnabled } from "@/dev/annotate/annotate"
import { ConnectPrompt } from "@/features/compose/ConnectPrompt"
import { PopoverNewEvent } from "@/features/compose/PopoverNewEvent"
import { EventDragOverlay } from "@/features/event-drag/EventDragOverlay"
import { DeleteConfirmDialog } from "@/features/event-editor/DeleteConfirmDialog"
import { PopoverEditEvent } from "@/features/event-editor/PopoverEditEvent"
import {
  DuplicateRecurrenceDialog,
  EditRecurrenceDialog,
} from "@/features/event-editor/RecurrenceConfirmDialog"
import { SheetEvent } from "@/features/event-editor/SheetEvent"
import { setOverlaysFocused } from "@/features/event-editor/popover"
import { PendingIcsImport } from "@/features/ics-import/PendingIcsImport"
import { SearchPalette } from "@/features/search/SearchPalette"
import { SettingsWindow } from "@/features/settings/SettingsWindow"
import { PluginInstallDialog } from "@/features/settings/plugins/PluginInstallDialog"
import { MassDeleteConfirmDialog } from "@/features/sync/MassDeleteConfirmDialog"
import { UpdateDialog } from "@/features/update/UpdateDialog"

import { Toaster } from "@/ui/toaster"

import { isWideWindow } from "@/stores/view"

/** Everything that floats over the window; each feature mounts its own overlay here. */
export function Overlays() {
  return (
    <View class="absolute">
      <View onFocusIn={() => setOverlaysFocused(true)} onFocusOut={() => setOverlaysFocused(false)}>
        <EventDragOverlay />
        <SearchPalette />
        <If when={isWideWindow()} else={<SheetEvent />}>
          <PopoverEditEvent />
          <PopoverNewEvent />
        </If>
        <EditRecurrenceDialog />
        <DuplicateRecurrenceDialog />
        <DeleteConfirmDialog />
        <ConnectPrompt />
        <SettingsWindow />
        <MassDeleteConfirmDialog />
        <PendingIcsImport />
        <PluginInstallDialog />
        <UpdateDialog />
        <If when={annotateEnabled}>
          <AnnotateOverlay />
        </If>
        <Toaster />
      </View>
    </View>
  )
}
