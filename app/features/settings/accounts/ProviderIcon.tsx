import { Image, token } from "nsh"

import type { ProviderInfo } from "@/api"

import { getProviderIcon, type IconType } from "./provider-details"

/** A plugin's icon wins over renCal's built-in ones. */
export function ProviderIcon(props: {
  slug: string | null
  info: ProviderInfo | undefined
  fallback?: IconType
  class?: string
}) {
  const builtin = () => getProviderIcon(props.slug) ?? props.fallback
  // Multicolor marks ignore the color.
  const iconProps = () => ({ class: props.class, color: token("muted-foreground") })
  return (
    <If when={props.info?.icon} else={<If when={builtin()}>{(Icon) => Icon()(iconProps())}</If>}>
      {(icon) => <Image src={icon()} class={props.class} />}
    </If>
  )
}
