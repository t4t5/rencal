import { Sheet, type SheetProps } from "nsh/base"
import { titleBar } from "nsh/desktop"

/** Keep the sheet's own controls below the Windows caption buttons. */
export function RightSheet(props: Omit<SheetProps, "side" | "popupStyle">) {
  return (
    <Sheet
      {...props}
      side="right"
      popupStyle={{ top: titleBar().right > 0 ? titleBar().height : 0 }}
    />
  )
}
