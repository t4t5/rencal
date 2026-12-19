import type { JSX } from "nsh"

import { Temporal } from "@/lib/temporal"

export interface DateRange {
  start: Temporal.PlainDate
  end: Temporal.PlainDate
}

export type IconType = (props: { class?: string }) => JSX.Element
