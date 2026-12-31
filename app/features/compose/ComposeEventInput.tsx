import {
  effect,
  type InputRef,
  keymap,
  Overlay,
  signal,
  Text,
  token,
  View,
  type ViewRef,
} from "nsh"

import { popupStop, STOP_PLACE } from "@/features/event-editor/popup-stops"

import { CloseIcon } from "@/icons"
import { Button } from "@/ui/button"
import { cn } from "@/ui/cn"
import { Input } from "@/ui/input"
import { typography } from "@/ui/theme"

import { flyingText, isFlying, startFlight } from "./FlyAnimation"
import { createDraftEvent, draftText, isDrafting, setDraftText } from "./draft"
import { segmentEventText } from "./magic-parser"

/*
 * Magic segments ("tomorrow at 7pm", "in London") get a dashed outline. The web
 * version measured them with a hidden mirror; here the mirror is the outline: the
 * same text in a row over the input, invisible, its parsed spans outlined.
 */
function MagicSegments(props: { text: string; caretIndex: number; caretX: number }) {
  const segments = () => segmentEventText(props.text)
  // The input doesn't report its scroll: it's how far the caret sits from where
  // its text would put it.
  const beforeCaret = signal(0)
  const scrolled = () => Math.min(0, props.caretX - TEXT_INSET - beforeCaret())
  return (
    <View
      class="absolute inset-0 justify-center overflow-hidden whitespace-nowrap"
      style={{ pointerEvents: "none", paddingLeft: TEXT_INSET }}
    >
      <Text
        class={cn(typography.body(), "absolute text-transparent")}
        onLayout={({ bounds }) => beforeCaret.set(bounds.size.width)}
      >
        {props.text.slice(0, props.caretIndex)}
      </Text>
      <View class="flex-row" style={{ transform: [{ translateX: scrolled() }] }}>
        <Each of={segments()}>
          {(segment) => (
            <View
              class={cn(
                segment().parsed &&
                  "rounded-(--radius-sm) outline-1 outline-dashed outline-muted-foreground/40 outline-offset-2",
              )}
            >
              <Text class={cn(typography.body(), "text-transparent")}>{segment().text}</Text>
            </View>
          )}
        </Each>
      </View>
    </View>
  )
}

const TEXT_INSET = 9

/** Mounted only while drafting, so a collapsed field doesn't take Escape or presses. */
function ExitListeners(props: { field: ViewRef | undefined; onExit: () => void }) {
  // Once clears the text; again leaves compose mode.
  keymap.bind(
    "escape",
    () => {
      if (draftText()) setDraftText("")
      else props.onExit()
    },
    { when: "always" },
  )

  return (
    // Draws nothing: it's how to hear a press outside the field.
    <Overlay
      anchor={props.field}
      class="size-0"
      onPressOutside={() => {
        if (!draftText()) props.onExit()
      }}
    />
  )
}

/** Always mounted under the "+", and inert until drafting starts. */
export function ComposeEventInput(props: { expanded: boolean; onExit: () => void }) {
  let input: InputRef | undefined
  let field: ViewRef | undefined

  const shownText = () => (isFlying() ? flyingText() : draftText())
  const showClear = () => isDrafting() && !!draftText()
  // The sidebar header steps Tab between this and the draft card under it.
  const stop = popupStop(STOP_PLACE.compose)
  const caretIndex = signal(0)
  const caretX = signal(TEXT_INSET)

  const create = () => {
    if (!draftText()) return
    void createDraftEvent(startFlight).then(props.onExit)
  }

  effect(() => {
    if (isDrafting()) input?.focus()
    else input?.blur()
  })

  return (
    <View ref={field} class={cn("relative w-full", !props.expanded && "opacity-0")}>
      <If when={isDrafting()}>
        <ExitListeners field={field} onExit={props.onExit} />
      </If>
      <Input
        ref={(ref) => {
          input = ref
          stop.ref(ref)
        }}
        testID="compose-input"
        readonly={!isDrafting()}
        // Desktop Tab treats every enabled input as a stop, whatever `focusable` says.
        disabled={!isDrafting()}
        // `disabled` doesn't stop GTK handing focus here (the window's first field).
        caret={isDrafting()}
        onFocus={() => {
          if (isDrafting()) stop.onFocus()
          else input?.blur()
        }}
        onBlur={stop.onBlur}
        variant="default"
        placeholder={isDrafting() ? "Meeting at 3pm" : ""}
        value={shownText()}
        class={cn(shownText() && "pr-9")}
        submitBehavior="submit"
        onChange={({ value }) => setDraftText(value)}
        onSubmit={create}
        onSelectionChange={({ start }) => caretIndex.set(start)}
        onCaretMove={({ bounds }) => caretX.set(bounds.origin.x)}
      />
      {/* Both stay mounted: a view added next to the field as the first letter
          lands takes the keys after it, so they're shown and hidden instead. */}
      <MagicSegments text={shownText()} caretIndex={caretIndex()} caretX={caretX()} />
      <View
        class={cn("absolute bottom-0 right-1 top-0 justify-center", !showClear() && "opacity-0")}
        style={{ pointerEvents: showClear() ? "auto" : "none" }}
      >
        <Button
          variant="ghost"
          size="icon-xs"
          round
          disabled={!showClear()}
          onPress={() => {
            setDraftText("")
            input?.focus()
          }}
        >
          <CloseIcon class="size-3.5" color={token("muted-foreground")} />
        </Button>
      </View>
    </View>
  )
}
