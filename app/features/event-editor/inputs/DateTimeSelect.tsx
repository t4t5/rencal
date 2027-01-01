import { computed, type JSX, signal, Text, token, View } from "nsh"
import { Button as BaseButton } from "nsh/base"

import { lastTimedRange } from "@/features/event-editor/last-timed-range"

import { ArrowRightIcon, ClockIcon, UndoIcon } from "@/icons"
import { Button } from "@/ui/button"
import { cn } from "@/ui/cn"
import { ItemMedia } from "@/ui/item"
import { typography } from "@/ui/theme"
import { Tooltip } from "@/ui/tooltip"

import {
  dateInEventZone,
  displayEndDate,
  eventTzid,
  isAllDay,
  isViewerZone,
  type EventTime,
  type EventTimeRange,
  withRangeDisplayEndDate,
  withRangeEndWallclockTime,
  withRangeStartDate,
  withRangeStartWallclockTime,
  withRangeTimeZone,
  withRangeViewerZone,
} from "@/models/event-time"
import { Temporal } from "@/platform/temporal"
import { timeFormat } from "@/stores/settings"

import { AllDayCheckbox } from "./AllDayCheckbox"
import { DatePicker } from "./DatePicker"
import { TimeInput } from "./TimeInput"
import { TimeZoneSelect } from "./TimeZoneSelect"

export type DateTimeRange = EventTimeRange

function ZoneSwitchButton(props: { locked: boolean; readOnly?: boolean; onPress: () => void }) {
  const label = () =>
    props.locked
      ? props.readOnly
        ? "Show in event's time zone"
        : "Switch to event's time zone to edit"
      : "Show in your time zone"

  return (
    <View tooltip={<Tooltip label={label()} />}>
      <BaseButton
        onPress={props.onPress}
        accessibilityLabel={label()}
        class="size-(--control-height-xs) items-center justify-center rounded-(--radius-md) bg-secondary hover:bg-secondary-hover"
      >
        <View style={{ transform: [{ scaleX: props.locked ? 1 : -1 }] }}>
          <UndoIcon color={token("muted-foreground")} />
        </View>
      </BaseButton>
    </View>
  )
}

/** Keep the end fields aligned, allowing extra room for AM/PM. */
function StartColumn(props: { arrow?: boolean; children: JSX.Element }) {
  return (
    <View
      class={cn(
        "flex-row items-center justify-between",
        timeFormat() === "12h" ? "w-[148px]" : "w-[136px]",
      )}
    >
      {props.children}
      <If when={props.arrow}>
        <ArrowRightIcon class="mr-1.5 shrink-0" color={token("muted-foreground")} />
      </If>
    </View>
  )
}

function TimeRow(props: {
  start: EventTime
  end: EventTime
  allDay: boolean
  readOnly?: boolean
  onChangeStart: (hour: number, minute: number) => void
  onChangeEnd: (hour: number, minute: number) => void
}) {
  const disabled = () => props.allDay || props.readOnly
  return (
    <View class={cn("flex-row items-center", props.allDay && "opacity-50")}>
      <StartColumn arrow>
        <TimeInput
          value={props.start}
          prefix={
            <ItemMedia>
              <ClockIcon color={token("muted-foreground")} />
            </ItemMedia>
          }
          disabled={disabled()}
          accessibilityLabel="Start time"
          onChange={props.onChangeStart}
        />
      </StartColumn>
      <TimeInput
        value={props.end}
        disabled={disabled()}
        accessibilityLabel="End time"
        onChange={props.onChangeEnd}
      />
    </View>
  )
}

function DateRow(props: {
  startDate: Temporal.PlainDate
  endDate: Temporal.PlainDate
  showIcon: boolean
  readOnly?: boolean
  onChangeStart: (date: Temporal.PlainDate) => void
  onChangeEnd: (date: Temporal.PlainDate) => void
}) {
  return (
    <View class="flex-row items-center">
      <StartColumn arrow={props.showIcon}>
        <DatePicker
          compact
          accessibilityLabel="Start date"
          class={cn(!props.showIcon && "ml-6")}
          date={props.startDate}
          setDate={props.onChangeStart}
          addon={
            <If when={props.showIcon}>
              <ItemMedia>
                <ClockIcon color={token("muted-foreground")} />
              </ItemMedia>
            </If>
          }
          readOnly={props.readOnly}
        />
      </StartColumn>
      <DatePicker
        compact
        accessibilityLabel="End date"
        class={cn(
          props.startDate.equals(props.endDate) &&
            "opacity-70 hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100",
        )}
        date={props.endDate}
        setDate={props.onChangeEnd}
        readOnly={props.readOnly}
      />
    </View>
  )
}

export function DateTimeSelect(props: {
  start: EventTime
  end: EventTime
  readOnly?: boolean
  onChange: (range: DateTimeRange) => void
  onAllDayChange: (checked: boolean) => void
}) {
  const range = () => ({ start: props.start, end: props.end })
  const allDay = () => isAllDay(props.start)
  const remembered = lastTimedRange(range)
  const tzid = () => eventTzid(props.start)
  const foreignZone = () => !allDay() && !isViewerZone(tzid())

  const timeZoneRequested = signal(false)
  const showTimeZone = () => !allDay() && (timeZoneRequested() || foreignZone())
  const canAddTimeZone = () => !allDay() && !props.readOnly && !showTimeZone()

  // Storing the zone ensures a newly loaded foreign zone starts locked.
  const unlockedTzid = signal<string | null>(null)
  const locked = () => foreignZone() && unlockedTzid() !== tzid()
  const inputsReadOnly = () => props.readOnly || locked()

  const shown = computed<EventTimeRange>(() => (locked() ? withRangeViewerZone(range()) : range()))
  // An all-day event with no remembered timed range has no times to show.
  const visibleTimeRange = () => (allDay() ? remembered() : shown())

  return (
    <View class="gap-1">
      <If when={visibleTimeRange()}>
        {(times) => (
          <TimeRow
            start={times().start}
            end={times().end}
            allDay={allDay()}
            readOnly={inputsReadOnly()}
            onChangeStart={(hour, minute) =>
              props.onChange(withRangeStartWallclockTime(range(), hour, minute))
            }
            onChangeEnd={(hour, minute) =>
              props.onChange(withRangeEndWallclockTime(range(), hour, minute))
            }
          />
        )}
      </If>
      <DateRow
        startDate={dateInEventZone(shown().start)}
        endDate={displayEndDate(shown())}
        showIcon={!visibleTimeRange()}
        readOnly={inputsReadOnly()}
        onChangeStart={(date) => props.onChange(withRangeStartDate(range(), date))}
        onChangeEnd={(date) => props.onChange(withRangeDisplayEndDate(range(), date))}
      />
      <If when={showTimeZone()}>
        <View class="flex-row items-center gap-1">
          <TimeZoneSelect
            value={shown().start}
            readOnly={inputsReadOnly()}
            defaultOpen={timeZoneRequested()}
            onChange={(zone) => {
              timeZoneRequested.set(true)
              unlockedTzid.set(zone)
              props.onChange(withRangeTimeZone(range(), zone))
            }}
          />
          <If when={foreignZone()}>
            <ZoneSwitchButton
              locked={locked()}
              readOnly={props.readOnly}
              onPress={() => unlockedTzid.set(locked() ? tzid() : null)}
            />
          </If>
        </View>
      </If>
      <If when={!props.readOnly || allDay()}>
        <View class="flex-row items-center">
          <StartColumn>
            <AllDayCheckbox
              checked={allDay()}
              onCheckedChange={props.onAllDayChange}
              readOnly={props.readOnly}
            />
          </StartColumn>
          <If when={canAddTimeZone()}>
            <Button variant="ghost" class="px-2" onPress={() => timeZoneRequested.set(true)}>
              <Text class={cn(typography.body(), "text-muted-foreground")}>Add timezone</Text>
            </Button>
          </If>
        </View>
      </If>
    </View>
  )
}
