import { Temporal } from "@js-temporal/polyfill"

/** Read a calendar day from the local components returned by a JS Date producer. */
export function jsDateToPlainDate(date: Date): Temporal.PlainDate {
  return new Temporal.PlainDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
}
