// The window's layout: which view shows, and whether the sidebar does.
import { LayoutAnimation, signal, windowSize } from "nsh"

import { localStorage } from "@/platform/local-storage"

const MD_BREAKPOINT = 768
const VIEW_KEY = "calendarView"
const COLLAPSED_KEY = "sidebarCollapsed"
const SIDEBAR_SLIDE_MS = 200

const view = signal("month")
const collapsed = signal(false)

export const calendarView = () => view()
/** Below `md` the window is one column: the sidebar alone, events in a sheet. */
export const isWideWindow = () => windowSize().width >= MD_BREAKPOINT
export const sidebarCollapsed = () => collapsed()

export function setCalendarView(id: string) {
  view.set(id)
  localStorage.setItem(VIEW_KEY, id)
}

export function toggleSidebar() {
  LayoutAnimation.configureNext(LayoutAnimation.create(SIDEBAR_SLIDE_MS, "easeInEaseOut"))
  collapsed.update((value) => !value)
  localStorage.setItem(COLLAPSED_KEY, String(collapsed()))
}

export function loadViewState() {
  view.set(localStorage.getItem(VIEW_KEY) ?? "month")
  collapsed.set(localStorage.getItem(COLLAPSED_KEY) === "true")
}
