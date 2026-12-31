import { AddAccountModal } from "@/features/settings/accounts/AddAccountModal"

import { closeConnectPrompt, connectPromptOpen } from "./draft"

/** Shown when composing needs a writable calendar and there's none. */
export function ConnectPrompt() {
  return (
    <If when={connectPromptOpen()}>
      <AddAccountModal onClose={closeConnectPrompt} />
    </If>
  )
}
