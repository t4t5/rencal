import type { RpcError, RpcErrorKind } from "rencal/native"

const errorKinds = {
  calendarNotFound: true,
  eventNotFound: true,
  providerNotFound: true,
  providerFailure: true,
  invalidInput: true,
  conflict: true,
  configuration: true,
  authentication: true,
  network: true,
  rateLimited: true,
  missingRelease: true,
  incompatible: true,
  invalidPackage: true,
  io: true,
  internal: true,
} satisfies Record<RpcErrorKind, true>

export type RenCalError = RpcError

export function isRenCalError(error: unknown): error is RenCalError {
  return (
    typeof error === "object" &&
    error !== null &&
    "kind" in error &&
    typeof error.kind === "string" &&
    Object.hasOwn(errorKinds, error.kind) &&
    "message" in error &&
    typeof error.message === "string"
  )
}

export function getErrorMessage(error: unknown, fallback: string): string {
  const message =
    isRenCalError(error) || error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : undefined
  return message?.trim() ? message : fallback
}
