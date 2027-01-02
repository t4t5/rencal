import { computed, View } from "nsh"

import { trackOrigin } from "./layout"

const LINE = "absolute bg-foreground/28"
const THICKNESS = 3

/**
 * The line between two months, drawn from the week a month starts in: above its
 * days, down the side of the 1st, and below the last days of the month before.
 */
export function MonthDivider(props: {
  index: () => number
  height: () => number
  width: () => number
}) {
  const column = computed(() => {
    const start = trackOrigin().add({ weeks: props.index() })
    return start.day === 1 ? 0 : start.daysInMonth - start.day + 1
  })
  // Starts on the grid's own line, the last pixel of the cell before.
  const left = () => (column() === 0 ? 0 : (column() / 7) * props.width() - 1)

  // The color is translucent, so the three lines meet without overlapping.
  return (
    <If when={column() < 7}>
      <View
        class="absolute left-0 right-0"
        style={{
          top: props.index() * props.height() - 1,
          height: props.height() + THICKNESS,
          pointerEvents: "none",
        }}
      >
        <View
          testID="month-divider-above"
          class={LINE}
          style={{ left: left(), right: 0, top: 0, height: THICKNESS }}
        />
        <If when={column() > 0}>
          <View
            testID="month-divider-side"
            class={LINE}
            style={{ left: left(), width: THICKNESS, top: THICKNESS, bottom: THICKNESS }}
          />
          <View
            testID="month-divider-below"
            class={LINE}
            style={{ left: 0, width: left() + THICKNESS, bottom: 0, height: THICKNESS }}
          />
        </If>
      </View>
    </If>
  )
}
