import { computed, signal } from "nsh"

import { eventKey } from "@/models/cal-events"
import { calendarEvents } from "@/stores/events"

// The sheet and popover show the same editor, for either a draft or one event.
const DRAFT = Symbol("draft")
const editor = signal<string | typeof DRAFT | null>(null)

export const activeEvent = computed(() => {
  const key = editor()
  return typeof key === "string"
    ? (calendarEvents().find((event) => eventKey(event) === key) ?? null)
    : null
})

export const setActiveEventKey = (key: string | null) => editor.set(key)
export const editingDraft = computed(() => editor() === DRAFT)
export const editDraft = () => editor.set(DRAFT)
