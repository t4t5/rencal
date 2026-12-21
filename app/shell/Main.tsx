import { View } from "nsh"

import { inspectable } from "@/dev/annotate/inspect"
import { activeView, views } from "@/features/view-switching/views"

import { MainHeader } from "./MainHeader"

export function Main() {
  return (
    <View class="flex-1 min-w-0">
      <MainHeader />
      <Each of={views()} key={(view) => view.id}>
        {(view) => (
          <If when={activeView().id === view().id}>
            <View ref={inspectable(`${view().name} view`, view().source)} class="flex-1 min-h-0">
              {view().component()}
            </View>
          </If>
        )}
      </Each>
    </View>
  )
}
