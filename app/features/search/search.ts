// Whether the search palette is open.
import { signal } from "nsh"

const open = signal(false)

export const searchOpen = () => open()
export const setSearchOpen = (next: boolean) => open.set(next)
