import { DatePicker as BaseDatePicker, type DatePickerProps } from "@/ui/date-picker"

import { currentDay } from "@/stores/clock"
import { firstDayOfWeek, showWeekNumbers } from "@/stores/settings"

/** The date picker, laid out as the user's settings have it. */
export function DatePicker(props: DatePickerProps) {
  return (
    <BaseDatePicker
      date={props.date}
      setDate={props.setDate}
      addon={props.addon}
      class={props.class}
      readOnly={props.readOnly}
      today={currentDay()}
      firstDayOfWeek={firstDayOfWeek()}
      showWeekNumbers={showWeekNumbers()}
    />
  )
}
