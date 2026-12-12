// @vitest-environment happy-dom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type { ProviderInfo } from "@/lib/api"

const api = vi.hoisted(() => ({
  providers: { list: vi.fn(), getConnectInfo: vi.fn() },
  notifications: { listen: vi.fn() },
}))
const connect = vi.hoisted(() => vi.fn())
const connectWithCredentials = vi.hoisted(() => vi.fn())

vi.mock("@/hooks/useConnectProvider", () => ({
  useConnectProvider: () => ({ connect, connectWithCredentials, isConnecting: false }),
}))
vi.mock("@/lib/api", () => ({
  api,
  getErrorMessage: (error: unknown, fallback: string) =>
    error instanceof Error && error.message.trim() ? error.message : fallback,
}))

let root: Root
let container: HTMLDivElement

function provider(slug: string): ProviderInfo {
  return { slug, name: null, icon: null, source: { kind: "bundled" }, on_path: false }
}

async function renderModal(onClose = vi.fn()) {
  const { AddAccountModal } = await import("./AddAccountModal")
  await act(async () => root.render(<AddAccountModal onClose={onClose} />))
  return { onClose }
}

function findButton(label: string) {
  return Array.from(document.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === label,
  )
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.clearAllMocks()
  api.notifications.listen.mockReturnValue({ ready: Promise.resolve(), unlisten: vi.fn() })
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it("keeps custom Google OAuth hidden behind the Advanced toggle by default", async () => {
  api.providers.list.mockResolvedValue([provider("google"), provider("icloud")])
  await renderModal()

  const advanced = findButton("Advanced")
  expect(advanced).toBeDefined()
  expect(advanced?.getAttribute("aria-expanded")).toBe("false")
  expect(findButton("Google (custom OAuth)")).toBeUndefined()

  await act(async () => advanced!.click())
  expect(advanced?.getAttribute("aria-expanded")).toBe("true")
  expect(findButton("Google (custom OAuth)")).toBeDefined()
})

it("hides the Advanced toggle when Google is not installed", async () => {
  api.providers.list.mockResolvedValue([provider("icloud")])
  await renderModal()

  expect(findButton("Advanced")).toBeUndefined()
})

it("validates, trims, masks Client Secret, and submits self-hosted Google OAuth", async () => {
  api.providers.list.mockResolvedValue([provider("google")])
  connectWithCredentials.mockResolvedValueOnce(null)
  const { onClose } = await renderModal()

  await act(async () => findButton("Advanced")!.click())
  await act(async () => findButton("Google (custom OAuth)")!.click())

  expect(document.body.textContent).toContain("Desktop app")
  expect(document.body.textContent).toContain("caldir.org")

  const clientIdInput = document.querySelector<HTMLInputElement>('input[placeholder="Client ID"]')!
  const clientSecretInput = document.querySelector<HTMLInputElement>(
    'input[placeholder="Client Secret"]',
  )!
  expect(clientIdInput.type).toBe("text")
  expect(clientSecretInput.type).toBe("password")

  // Whitespace-only input fails validation without calling RPC
  await act(async () => {
    setInputValue(clientIdInput, "   ")
    setInputValue(clientSecretInput, "  ")
  })
  await act(async () => findButton("Connect Google")!.click())
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "Please enter both Client ID and Client Secret",
  )
  expect(connectWithCredentials).not.toHaveBeenCalled()

  // Valid trimmed values call connectWithCredentials with hosted: false
  await act(async () => {
    setInputValue(clientIdInput, "  my-id.apps.googleusercontent.com  ")
    setInputValue(clientSecretInput, "  my-secret  ")
  })
  await act(async () => findButton("Connect Google")!.click())

  expect(connectWithCredentials).toHaveBeenCalledWith(
    "google",
    [
      { id: "client_id", value: "my-id.apps.googleusercontent.com" },
      { id: "client_secret", value: "my-secret" },
    ],
    { hosted: false },
  )
  expect(onClose).toHaveBeenCalled()
})

it("shows actionable errors and allows returning to provider selection", async () => {
  api.providers.list.mockResolvedValue([provider("google")])
  connectWithCredentials.mockRejectedValueOnce(new Error("OAuth provider returned access_denied"))
  const { onClose } = await renderModal()

  await act(async () => findButton("Advanced")!.click())
  await act(async () => findButton("Google (custom OAuth)")!.click())

  const clientIdInput = document.querySelector<HTMLInputElement>('input[placeholder="Client ID"]')!
  const clientSecretInput = document.querySelector<HTMLInputElement>(
    'input[placeholder="Client Secret"]',
  )!

  await act(async () => {
    setInputValue(clientIdInput, "my-id")
    setInputValue(clientSecretInput, "my-secret")
  })
  await act(async () => findButton("Connect Google")!.click())

  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "OAuth provider returned access_denied",
  )
  expect(onClose).not.toHaveBeenCalled()

  await act(async () => findButton("Back")!.click())
  expect(findButton("Google")).toBeDefined()
})
