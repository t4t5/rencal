import { useState } from "react"

import { Button } from "@/components/ui/button"
import { DialogDescription, DialogHeader, DialogTitle, Modal } from "@/components/ui/dialog"

import { useProviders } from "@/hooks/useProviders"
import type { ProviderField } from "@/lib/api"
import { findProvider, getProviderDisplayName } from "@/lib/providers"

import { ChevronDownIcon } from "@/icons/chevron-down"
import { ChevronRightIcon } from "@/icons/chevron-right"

import { CredentialsForm } from "./CredentialsForm"
import { CustomOAuthForm } from "./CustomOAuthForm"
import { LocalCalendarForm } from "./LocalCalendarForm"
import { ProviderIcon } from "./ProviderIcon"
import { ProviderList } from "./ProviderList"

export type ModalStep =
  | { kind: "select-provider" }
  | { kind: "setup"; provider: string; instructions: string; fields: ProviderField[] }
  | { kind: "credentials"; provider: string; fields: ProviderField[] }
  | { kind: "custom-oauth"; provider: string }
  | { kind: "local-calendar" }

export function AddAccountModal({
  onClose,
  showLocalOnlyOption,
  initialStep,
}: {
  onClose: () => void
  showLocalOnlyOption?: boolean
  initialStep?: ModalStep
}) {
  const [step, setStep] = useState<ModalStep>(initialStep ?? { kind: "select-provider" })
  const [showAdvanced, setShowAdvanced] = useState(false)
  const { providers } = useProviders()
  const googleProvider = findProvider(providers, "google")
  const providerName = (provider: string) =>
    getProviderDisplayName(provider, findProvider(providers, provider))

  return (
    <Modal onClose={onClose}>
      {step.kind === "select-provider" && (
        <>
          <DialogHeader>
            <DialogTitle>Connect calendar</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col items-center gap-3">
            <ProviderList onClose={onClose} onSetStep={setStep} />

            {showLocalOnlyOption && (
              <div className="w-60 flex flex-col">
                <Button variant="ghost" onClick={() => setStep({ kind: "local-calendar" })}>
                  Local-only calendar
                </Button>
              </div>
            )}

            {googleProvider && (
              <div className="w-60 flex flex-col gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={showAdvanced}
                  className="gap-1.5 text-muted-foreground"
                  onClick={() => setShowAdvanced((prev) => !prev)}
                >
                  {showAdvanced ? (
                    <ChevronDownIcon className="size-3.5" />
                  ) : (
                    <ChevronRightIcon className="size-3.5" />
                  )}
                  Advanced
                </Button>

                {showAdvanced && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="gap-3"
                    onClick={() => setStep({ kind: "custom-oauth", provider: "google" })}
                  >
                    <ProviderIcon slug="google" info={googleProvider} className="size-4" />
                    Google (custom OAuth)
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {step.kind === "setup" && (
        <>
          <DialogHeader>
            <DialogTitle>Connect {providerName(step.provider)}</DialogTitle>
            <DialogDescription>{step.instructions}</DialogDescription>
          </DialogHeader>

          <Button
            className="justify-self-center"
            onClick={() =>
              setStep({ kind: "credentials", provider: step.provider, fields: step.fields })
            }
          >
            Continue
          </Button>
        </>
      )}

      {step.kind === "credentials" && (
        <>
          <DialogHeader>
            <DialogTitle>Connect {providerName(step.provider)}</DialogTitle>
          </DialogHeader>

          <CredentialsForm
            // A follow-up form (e.g. a 2FA code) starts with empty values.
            key={step.fields.map((field) => field.id).join()}
            step={step}
            providerName={providerName(step.provider)}
            onNextStep={(fields) =>
              setStep({ kind: "credentials", provider: step.provider, fields })
            }
            onClose={onClose}
          />
        </>
      )}

      {step.kind === "custom-oauth" && (
        <CustomOAuthForm
          provider={step.provider}
          providerName={providerName(step.provider)}
          onBack={() => setStep({ kind: "select-provider" })}
          onClose={onClose}
        />
      )}

      {step.kind === "local-calendar" && <LocalCalendarForm onClose={onClose} />}
    </Modal>
  )
}
