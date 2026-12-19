import {
  Caldir,
  type CredentialFieldInput,
  type CredentialsConnectResult,
  type ProviderConnectInfo,
  type ProviderField,
  type ProviderInfo,
} from "rencal/native"

import type { Calendar } from "@/lib/api/calendars"

export type { CredentialFieldInput, ProviderField, ProviderInfo }

/**
 * Rescans for provider binaries (bundled, plugins, `PATH`), sorted by slug.
 * Slugs are open strings.
 */
export function listProviders(): Promise<ProviderInfo[]> {
  return Caldir.listProviders()
}

export function getProviderConnectInfo(providerName: string): Promise<ProviderConnectInfo> {
  return Caldir.getProviderConnectInfo(providerName)
}

/** Runs the provider's OAuth flow and returns the calendars it added. */
export function connectProvider(providerName: string): Promise<Calendar[]> {
  return Caldir.connectProvider(providerName)
}

/** Stops waiting on a browser sign-in; the pending `connectProvider` rejects. */
export function cancelProviderConnect(): Promise<void> {
  return Caldir.cancelProviderConnect()
}

/**
 * Submits a credentials form. The provider either finishes connecting or asks
 * for another form (e.g. a 2FA code), which is submitted the same way.
 */
export function connectProviderWithCredentials(
  providerName: string,
  credentials: CredentialFieldInput[],
): Promise<CredentialsConnectResult> {
  return Caldir.connectProviderWithCredentials(providerName, credentials)
}

/** Resolves when the stored account can still reach the provider; rejects otherwise. */
export function checkProviderConnection(providerName: string, account: string): Promise<void> {
  return Caldir.checkProviderConnection(providerName, account)
}

/** Deletes the account's calendars from this computer; the remote is untouched. */
export function removeProviderAccount(providerName: string, account: string): Promise<void> {
  return Caldir.deleteAccount(providerName, account)
}

export const providers = {
  list: listProviders,
  getConnectInfo: getProviderConnectInfo,
  connect: connectProvider,
  connectWithCredentials: connectProviderWithCredentials,
  cancelConnect: cancelProviderConnect,
  checkConnection: checkProviderConnection,
  removeAccount: removeProviderAccount,
} as const
