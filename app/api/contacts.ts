import { Caldir, type Contact } from "rencal/native"

export type { Contact }

/** Attendees seen across local events, for autocomplete. */
export function listContacts(): Promise<Contact[]> {
  return Caldir.listContacts()
}

export const contacts = { list: listContacts } as const
