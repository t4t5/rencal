import { platform } from "nsh"

export const isMacOS = platform.os === "macos"
export const isWindows = platform.os === "windows"
