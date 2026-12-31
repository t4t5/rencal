import type { JSX } from "nsh"

import { MonthView } from "@/views/month/MonthView"
import { DayView, WeekView } from "@/views/week/WeekView"
import { YearView } from "@/views/year/YearView"

export type ViewDescriptor = {
  id: string
  name: string
  component: () => JSX.Element
  source: string
}

type BuiltinView = ViewDescriptor & {
  shortcut?: string
  // A separate macOS menu shortcut keeps Cmd+W and Cmd+M available.
  menuShortcut?: string
}

export const DEFAULT_VIEW: BuiltinView = {
  id: "month",
  name: "Month",
  component: MonthView,
  source: "views/month/",
  shortcut: "m",
  menuShortcut: "mod+3",
}

/** Display order in the switcher, command palette and macOS menu. */
export const BUILTIN_VIEWS: readonly BuiltinView[] = [
  {
    id: "day",
    name: "Day",
    component: DayView,
    source: "views/week/",
    shortcut: "d",
    menuShortcut: "mod+1",
  },
  {
    id: "week",
    name: "Week",
    component: WeekView,
    source: "views/week/",
    shortcut: "w",
    menuShortcut: "mod+2",
  },
  DEFAULT_VIEW,
  {
    id: "year",
    name: "Year",
    component: YearView,
    source: "views/year/",
    shortcut: "y",
    menuShortcut: "mod+4",
  },
]
