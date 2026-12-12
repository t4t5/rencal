import { FormEvent, useId, useState } from "react"

import { Button } from "@/components/ui/button"
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"

import { useConnectProvider } from "@/hooks/useConnectProvider"
import { getErrorMessage } from "@/lib/api"

export const CustomOAuthForm = ({
  provider,
  providerName,
  onBack,
  onClose,
}: {
  provider: string
  providerName: string
  onBack: () => void
  onClose: () => void
}) => {
  const clientIdInputId = useId()
  const clientSecretInputId = useId()
  const [clientId, setClientId] = useState("")
  const [clientSecret, setClientSecret] = useState("")
  const [error, setError] = useState<string | null>(null)
  const { connectWithCredentials, isConnecting } = useConnectProvider()

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    const trimmedClientId = clientId.trim()
    const trimmedClientSecret = clientSecret.trim()

    if (!trimmedClientId || !trimmedClientSecret) {
      setError("Please enter both Client ID and Client Secret")
      return
    }

    try {
      await connectWithCredentials(
        provider,
        [
          { id: "client_id", value: trimmedClientId },
          { id: "client_secret", value: trimmedClientSecret },
        ],
        { hosted: false },
      )
      onClose()
    } catch (err) {
      setError(getErrorMessage(err, "Failed to connect account"))
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Connect {providerName}</DialogTitle>
        <DialogDescription>
          Sign in directly using your own Google Cloud OAuth Desktop app credentials. Auth codes and
          token refreshes bypass caldir.org.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 w-full">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={clientIdInputId}>Client ID</Label>
          <Input
            id={clientIdInputId}
            variant="default"
            type="text"
            autoComplete="off"
            autoFocus
            placeholder="Client ID"
            value={clientId}
            disabled={isConnecting}
            onChange={(e) => setClientId(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={clientSecretInputId}>Client Secret</Label>
          <PasswordInput
            id={clientSecretInputId}
            variant="default"
            autoComplete="off"
            placeholder="Client Secret"
            value={clientSecret}
            disabled={isConnecting}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex justify-between gap-2 pt-2">
          <Button type="button" variant="ghost" disabled={isConnecting} onClick={onBack}>
            Back
          </Button>
          <Button type="submit" disabled={isConnecting}>
            {isConnecting ? "Connecting..." : `Connect ${providerName}`}
          </Button>
        </div>
      </form>
    </>
  )
}
