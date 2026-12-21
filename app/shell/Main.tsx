import { View } from "nsh"

import { inspectable } from "@/dev/annotate/inspect"
import { resolveView, views } from "@/views/manifest"

import { calendarView } from "@/stores/view"

import { MainHeader } from "./MainHeader"

export function Main() {
  return (
    <View class="flex-1 min-w-0">
      <MainHeader />
      <Each of={views()} key={(view) => view.id}>
        {(view) => (
          <If when={resolveView(calendarView()).id === view().id}>
            <View
              ref={inspectable(`${view().name} view`, `views/${view().id}/`)}
              class="flex-1 min-h-0"
            >
              {view().component()}
            </View>
          </If>
        )}
      </Each>
    </View>
  )
}
