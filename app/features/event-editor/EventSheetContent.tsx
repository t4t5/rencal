import { type JSX, Scroll, View } from "nsh"
import { titleBar } from "nsh/desktop"

import { inspectable } from "@/dev/annotate/inspect"

import { isWindows } from "@/platform/os"

/** Keep the Windows caption buttons over the sheet background as the form scrolls. */
export function EventSheetContent(props: { menu?: JSX.Element; children?: JSX.Element }) {
  return (
    <View
      ref={inspectable("Event sheet", "features/event-editor/SheetEvent.tsx", { floating: true })}
      class="flex-1 min-h-0"
    >
      <If when={isWindows}>
        <View
          class="shrink-0 flex-row items-center pl-2"
          style={{ height: titleBar().height, paddingRight: titleBar().right }}
          desktop={{ windowDrag: true }}
        >
          {props.menu}
        </View>
      </If>
      <Scroll class="flex-1 min-h-0" testID="event-sheet-scroll">
        {props.children}
      </Scroll>
    </View>
  )
}
