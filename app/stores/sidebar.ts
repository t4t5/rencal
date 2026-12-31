import { LayoutAnimation, signal } from "nsh"

import { localStorage } from "@/platform/local-storage"

const COLLAPSED_KEY = "sidebarCollapsed"
const SIDEBAR_SLIDE_MS = 200

const collapsed = signal(false)

export const sidebarCollapsed = () => collapsed()

export function toggleSidebar() {
  LayoutAnimation.configureNext(LayoutAnimation.create(SIDEBAR_SLIDE_MS, "easeInEaseOut"))
  collapsed.update((value) => !value)
  localStorage.setItem(COLLAPSED_KEY, String(collapsed()))
}

export function loadSidebarState() {
  collapsed.set(localStorage.getItem(COLLAPSED_KEY) === "true")
}
