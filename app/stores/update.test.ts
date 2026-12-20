import { describe, expect, test as it } from "nsh/test"
import type { AppUpdate } from "nsh/updater"

import { DOWNLOAD_PAGE_URL, manualUpdateUrl } from "@/stores/update"

const archive =
  "https://github.com/t4t5/rencal/releases/download/v0.12.0/renCal-0.12.0-linux-x86_64.tar.gz"
const appUpdate = (canInstall: boolean): AppUpdate => ({
  version: "0.12.0",
  url: archive,
  canInstall,
  shell: false,
})

describe("manualUpdateUrl", () => {
  it("sends system package installs to the download page, not the archive", () => {
    expect(manualUpdateUrl(appUpdate(false))).toBe(DOWNLOAD_PAGE_URL)
    expect(DOWNLOAD_PAGE_URL).toBe("https://rencal.org/download/")
  })

  it("leaves self-installing updates to the updater", () => {
    expect(manualUpdateUrl(appUpdate(true))).toBeNull()
  })
})
