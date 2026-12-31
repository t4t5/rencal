/*
 * App updates: a check at launch, then the download and the swap when the user
 * agrees. Where the app can't replace itself (a system package), the update
 * opens the download page instead.
 */
import { openUrl, signal, untracked } from "nsh"
import { type AppUpdate, checkForUpdate, downloadUpdate, installAndRestart } from "nsh/updater"

import { getErrorMessage } from "@/api"
import { logger } from "@/platform/logger"

export type UpdatePhase = "idle" | "downloading" | "installing"

const update = signal<AppUpdate | null>(null)
const phase = signal<UpdatePhase>("idle")
const progress = signal<number | null>(null)
const error = signal<string | null>(null)
const prompt = signal(false)

export const availableUpdate = () => update()
export const updatePhase = () => phase()
export const updateError = () => error()
export const updatePromptOpen = () => prompt()

/** What the install action says: `idle`, or how far the update has come. */
export function updateActionLabel(idle: string) {
  if (phase() === "installing") return "Installing…"
  if (phase() !== "downloading") return idle
  const share = progress()
  return share === null ? "Downloading…" : `Downloading ${Math.round(share * 100)}%`
}

export const closeUpdatePrompt = () => prompt.set(false)

/** Covers every install method: AUR, deb, rpm, AppImage, Homebrew and dmg. */
export const DOWNLOAD_PAGE_URL = "https://rencal.org/download/"

/**
 * Where to send the user for an update the app can't install itself, or null
 * when it can. The manifest's `url` is the updater's raw archive, not a package.
 */
export const manualUpdateUrl = (found: AppUpdate) => (found.canInstall ? null : DOWNLOAD_PAGE_URL)

/** Downloads the update and restarts into it, or opens the download page. */
export async function installUpdate() {
  const found = untracked(update)
  if (!found || untracked(phase) !== "idle") return
  const manualUrl = manualUpdateUrl(found)
  if (manualUrl) {
    prompt.set(false)
    await openUrl(manualUrl)
    return
  }
  error.set(null)
  progress.set(null)
  phase.set("downloading")
  try {
    await downloadUpdate(({ received, total }) => progress.set(total ? received / total : null))
    phase.set("installing")
    // Settles only on failure: the app quits and the new version starts.
    await installAndRestart()
  } catch (e) {
    logger.error("Update failed:", e)
    error.set(getErrorMessage(e, "The update couldn’t be installed"))
    phase.set("idle")
  }
}

/** Checks once at launch, and asks about an update the app can install itself. */
export function startUpdates() {
  checkForUpdate()
    .then((found) => {
      update.set(found)
      if (found?.canInstall) prompt.set(true)
    })
    .catch((e: unknown) => logger.warn("Update check failed:", e))
}
