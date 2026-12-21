import { token } from "nsh"

import { PushpinIcon } from "@/icons"
import { InputGroup } from "@/ui/input-group"
import { TextareaInner } from "@/ui/textarea"

export function LocationInput(props: {
  value?: string | null
  onChange: (location: string) => void
  onClose?: () => void
  readOnly?: boolean
}) {
  return (
    <InputGroup readOnly={props.readOnly}>
      <PushpinIcon color={token("muted-foreground")} />
      <TextareaInner
        class="flex-1"
        placeholder="Location"
        value={props.value ?? ""}
        readonly={props.readOnly}
        submitBehavior="submit"
        onChange={({ value }) => props.onChange(value)}
        onSubmit={() => props.onClose?.()}
      />
    </InputGroup>
  )
}
