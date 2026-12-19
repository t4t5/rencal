import {
  Keys,
  type KeyBinding as UserKeyBinding,
  type KeyEdit,
  type KeysSnapshot,
} from "rencal/native"

export type { KeyEdit, KeysSnapshot, UserKeyBinding }

/** Bindings from `~/.config/rencal/keys.toml`; `keys-changed` reports later edits. */
export function getKeys(): Promise<KeysSnapshot> {
  return Keys.get()
}

/** Change entries in keys.toml, keeping the rest of the file as written. */
export function editKeys(edits: KeyEdit[]): Promise<KeysSnapshot> {
  return Keys.edit(edits)
}

export const keys = {
  get: getKeys,
  edit: editKeys,
} as const
