import { nativeModule } from "nsh"

/** The zone data `Zones` in `rencal/native` has (jiff). */
interface NativeZones {
  zoneOffsetMs(tz: string, epochMs: number): number | null
  zoneInstantsMs(tz: string, localMs: number): number[]
  systemZone(): string
  zones(): string[]
  zoneAbbreviation(tz: string, epochMs: number): string | null
}

let zones: NativeZones | undefined

/**
 * `Zones`, looked up rather than imported: the SDK runs `platform/temporal.ts` and
 * `models/event-time` on it, and plugin bundles can't import `rencal/native`.
 * It's the one export of it view plugins' engines keep (`plugins/view_host.rs`).
 */
export const nativeZones = (): NativeZones =>
  (zones ??= nativeModule<{ Zones: NativeZones }>("rencal/native").Zones)
