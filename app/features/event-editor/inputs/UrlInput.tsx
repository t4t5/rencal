import { openUrl, Text, token, View } from "nsh"

import {
  type DetectedUrl,
  detectedUrlSourceLabel,
  toOpenableUrl,
} from "@/features/event-editor/event-url"

import { ArrowUpRightIcon, LinkIcon, QuestionMarkCircleIcon } from "@/icons"
import { Button } from "@/ui/button"
import { cn } from "@/ui/cn"
import { InputInner } from "@/ui/input"
import { InputGroup } from "@/ui/input-group"
import { typography } from "@/ui/theme"
import { Tooltip } from "@/ui/tooltip"

/**
 * A read-only link row. Only the URL text is pressable, so a stray press on the
 * row doesn't open the browser. A hint says where the link came from.
 */
function UrlLink(props: { url: string; hint?: string }) {
  return (
    <InputGroup readOnly>
      <LinkIcon color={token("muted-foreground")} />
      <View class="min-w-0 flex-1 flex-row">
        <Text
          role="link"
          onPress={() => void openUrl(toOpenableUrl(props.url))}
          class={cn(typography.body(), "truncate py-1 text-foreground hover:underline")}
        >
          {props.url}
        </Text>
      </View>
      <If when={props.hint}>
        <View class="opacity-0 group-hover:opacity-100" tooltip={<Tooltip label={props.hint!} />}>
          <QuestionMarkCircleIcon color={token("muted-foreground")} />
        </View>
      </If>
    </InputGroup>
  )
}

export function UrlInput(props: {
  value?: string | null
  onChange: (url: string) => void
  onClose?: () => void
  readOnly?: boolean
  /** A link found in the event's location or notes, shown above the field. */
  detected?: DetectedUrl | null
}) {
  const url = () => props.value?.trim() ?? ""

  return (
    <>
      <If when={props.detected}>
        {(detected) => (
          <UrlLink url={detected().url} hint={detectedUrlSourceLabel[detected().source]} />
        )}
      </If>
      <If
        when={!props.readOnly}
        else={
          <If when={url()}>
            <UrlLink url={url()} />
          </If>
        }
      >
        <InputGroup>
          <LinkIcon color={token("muted-foreground")} />
          <InputInner
            testID="event-url"
            placeholder="Add link"
            value={props.value ?? ""}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            onChange={({ value }) => props.onChange(value)}
            onSubmit={() => props.onClose?.()}
          />
          {/* Kept mounted: a sibling mounting next to the focused field steals its keys. */}
          <View
            class={cn(!url() && "opacity-0")}
            style={{ pointerEvents: url() ? "auto" : "none" }}
          >
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={!url()}
              accessibilityLabel="Open link"
              onPress={() => void openUrl(toOpenableUrl(url()))}
            >
              <ArrowUpRightIcon color={token("muted-foreground")} />
            </Button>
          </View>
        </InputGroup>
      </If>
    </>
  )
}
