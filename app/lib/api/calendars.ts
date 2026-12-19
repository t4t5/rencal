import { Caldir, type Calendar } from "rencal/native"

export type { Calendar }

export function listCalendars(): Promise<Calendar[]> {
  return Caldir.listCalendars()
}

export function createLocalCalendar(name: string, color: string | null): Promise<Calendar> {
  return Caldir.createLocalCalendar(name, color)
}

export function renameCalendar(calendarSlug: string, name: string): Promise<void> {
  return Caldir.renameCalendar(calendarSlug, name)
}

export function setCalendarColor(calendarSlug: string, color: string): Promise<void> {
  return Caldir.setCalendarColor(calendarSlug, color)
}

export function deleteCalendar(calendarSlug: string): Promise<void> {
  return Caldir.deleteCalendar(calendarSlug)
}

export const calendars = {
  list: listCalendars,
  create: createLocalCalendar,
  rename: renameCalendar,
  setColor: setCalendarColor,
  delete: deleteCalendar,
} as const
