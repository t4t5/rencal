import { type JSX, View } from "nsh"
import type { RRule, RRuleSet } from "rrule"

import { AllDayCheckbox } from "@/features/event-editor/inputs/AllDayCheckbox"
import { AttendeesDisplay } from "@/features/event-editor/inputs/AttendeesDisplay"
import { AvailabilitySelect } from "@/features/event-editor/inputs/AvailabilitySelect"
import { CalendarSelect } from "@/features/event-editor/inputs/CalendarSelect"
import { ConferenceDisplay } from "@/features/event-editor/inputs/ConferenceDisplay"
import { type DateTimeRange, DateTimeSelect } from "@/features/event-editor/inputs/DateTimeSelect"
import { EventColorPicker } from "@/features/event-editor/inputs/EventColorPicker"
import { LocationInput } from "@/features/event-editor/inputs/LocationInput"
import { NotesInput } from "@/features/event-editor/inputs/NotesInput"
import { ReminderSelect } from "@/features/event-editor/inputs/ReminderSelect"
import { RepeatSelect } from "@/features/event-editor/inputs/RepeatSelect"
import { RsvpBar } from "@/features/event-editor/inputs/RsvpBar"
import { RsvpSelect } from "@/features/event-editor/inputs/RsvpSelect"
import { UrlInput } from "@/features/event-editor/inputs/UrlInput"

import { typography } from "@/themes"
import { cn } from "@/ui/cn"
import { Textarea } from "@/ui/textarea"

import type { Calendar } from "@/api"
import type { EventAttendee, EventAvailability, ResponseStatus } from "@/models/cal-events"
import type { EventConference } from "@/models/conference"
import type { EventTime } from "@/models/event-time"

import { supportsEventColor } from "./event-colors"
import { detectEventUrl } from "./event-url"
import { popupStop, STOP_PLACE } from "./popup-stops"

const Separator = () => <View class="h-px bg-border opacity-75" />

function Title(props: {
  value?: string | null
  readonly?: boolean
  autoFocus?: boolean
  onChange: (summary: string) => void
  onSubmit: () => void
}) {
  const stop = popupStop(STOP_PLACE.title)
  return (
    <Textarea
      {...stop}
      autoFocus={props.autoFocus}
      testID="event-summary"
      placeholder="Event Title"
      value={props.value ?? ""}
      class={cn(typography.bodyLg(), "font-medium")}
      readonly={props.readonly}
      submitBehavior="submit"
      onChange={({ value }) => props.onChange(value)}
      onSubmit={() => props.onSubmit()}
    />
  )
}

function Notes(props: {
  value?: string | null
  readonly?: boolean
  onChange: (notes: string) => void
}) {
  const stop = popupStop(STOP_PLACE.notes)
  return (
    <NotesInput
      inputRef={stop.ref}
      onFocus={stop.onFocus}
      onBlur={stop.onBlur}
      value={props.value}
      onChange={props.onChange}
      readOnly={props.readonly}
    />
  )
}

function Section(props: { flushTop?: boolean; flushBottom?: boolean; children?: JSX.Element }) {
  return (
    <View class={cn("gap-1 py-2", props.flushTop && "pt-0", props.flushBottom && "pb-0")}>
      {props.children}
    </View>
  )
}

export function EventInfo(props: {
  readonly?: boolean
  /** Focus the title once it's on screen; `focus()` before that does nothing on Linux. */
  autoFocusSummary?: boolean
  summary?: string | null
  onChangeSummary: (summary: string) => void
  onClose?: () => void
  start: EventTime
  end: EventTime
  onChangeDateTime: (range: DateTimeRange) => void
  availability: EventAvailability
  onAvailabilityChange: (availability: EventAvailability) => void
  allDay: boolean
  onAllDayChange: (checked: boolean) => void
  location?: string | null
  onLocationChange: (location: string) => void
  url?: string | null
  onUrlChange: (url: string) => void
  recurrence: RRule | RRuleSet | null
  onRecurrenceChange: (recurrence: RRule | RRuleSet | null) => void
  calendar?: Calendar
  onCalendarChange: (calendarId: string) => void
  color?: string | null
  onColorChange?: (color: string | null) => void
  description?: string | null
  onDescriptionChange: (description: string) => void
  organizer?: EventAttendee | null
  attendees?: EventAttendee[]
  onAttendeesChange?: (attendees: EventAttendee[]) => void
  conference?: EventConference | null
  onConferenceChange?: (conference: EventConference | null) => void
  reminders?: number[]
  onReminderAdd: (mins: number) => void
  onReminderRemove: (mins: number) => void
  onRsvp?: (response: ResponseStatus) => void
  userResponseStatus?: ResponseStatus | null
  isPendingInvite?: boolean
}) {
  const canEdit = () => !props.readonly
  const showSummary = () => canEdit() || !!props.summary?.trim()
  const hasAttendees = () => !!props.attendees?.length

  // Links in the location or notes double as a "virtual" URL field.
  const detectedUrl = () =>
    detectEventUrl({
      url: props.url ?? null,
      description: props.description ?? null,
      location: props.location ?? null,
      conference: props.conference ?? null,
    })

  // With attendees the three groups get separators; without, they read as one.
  const groupGap = () => (hasAttendees() ? undefined : "gap-1")

  return (
    <View class="grow">
      <If when={showSummary()}>
        <Section flushTop>
          <View class="min-h-(--control-height) justify-center">
            <Title
              value={props.summary}
              readonly={props.readonly}
              autoFocus={props.autoFocusSummary}
              onChange={props.onChangeSummary}
              onSubmit={() => props.onClose?.()}
            />
          </View>
        </Section>
        <Separator />
      </If>

      <View
        class={cn(
          groupGap(),
          !hasAttendees() && "py-2",
          !hasAttendees() && !showSummary() && "pt-0",
        )}
      >
        <View
          class={cn("gap-1", hasAttendees() && "py-2", hasAttendees() && !showSummary() && "pt-0")}
        >
          <If when={canEdit() || !!props.location?.trim()}>
            <LocationInput
              value={props.location}
              onChange={props.onLocationChange}
              onClose={props.onClose}
              readOnly={props.readonly}
            />
          </If>
          <DateTimeSelect
            start={props.start}
            end={props.end}
            readOnly={props.readonly}
            onChange={props.onChangeDateTime}
          />
          <If when={canEdit() || props.allDay}>
            <AllDayCheckbox
              checked={props.allDay}
              onCheckedChange={props.onAllDayChange}
              readOnly={props.readonly}
            />
          </If>
          <If when={canEdit() || props.recurrence}>
            <RepeatSelect
              value={props.recurrence}
              start={props.start}
              onChange={props.onRecurrenceChange}
              readOnly={props.readonly}
            />
          </If>
          <ConferenceDisplay
            conference={props.conference}
            location={props.location}
            calendar={props.calendar}
            readonly={props.readonly}
            onConferenceChange={props.onConferenceChange}
          />
        </View>

        <If when={hasAttendees()}>
          <Separator />
        </If>
        <If when={hasAttendees() || canEdit()}>
          <View class={cn(hasAttendees() && "py-2")}>
            <AttendeesDisplay
              organizer={props.organizer}
              attendees={props.attendees}
              readOnly={props.readonly}
              onAttendeesChange={props.onAttendeesChange}
            />
          </View>
        </If>
        <If when={hasAttendees()}>
          <Separator />
        </If>

        <View class={cn("gap-1", hasAttendees() && "py-2")}>
          <If when={canEdit() || !!props.url?.trim() || detectedUrl()}>
            <UrlInput
              value={props.url}
              onChange={props.onUrlChange}
              onClose={props.onClose}
              readOnly={props.readonly}
              detected={detectedUrl()}
            />
          </If>
          <ReminderSelect
            reminders={props.reminders ?? []}
            onSelect={props.onReminderAdd}
            onRemove={props.onReminderRemove}
          />
          <If
            when={canEdit() && props.onColorChange && supportsEventColor(props.calendar)}
            else={
              <CalendarSelect
                calendar={props.calendar}
                onChange={props.onCalendarChange}
                readOnly={props.readonly}
              />
            }
          >
            <View class="flex-row gap-1">
              <View class="min-w-0 flex-1">
                <CalendarSelect calendar={props.calendar} onChange={props.onCalendarChange} />
              </View>
              <EventColorPicker
                color={props.color ?? null}
                calendar={props.calendar}
                onChange={(color) => props.onColorChange?.(color)}
              />
            </View>
          </If>
          <AvailabilitySelect
            value={props.availability}
            onChange={props.onAvailabilityChange}
            readOnly={props.readonly}
          />
          <If when={canEdit() || !!props.description?.trim()}>
            <Notes
              value={props.description}
              readonly={props.readonly}
              onChange={props.onDescriptionChange}
            />
          </If>
        </View>
      </View>

      <If when={props.onRsvp}>
        <Separator />
        <Section flushBottom>
          <If
            when={props.isPendingInvite}
            else={
              <RsvpSelect
                status={props.userResponseStatus}
                onRsvp={(response) => props.onRsvp?.(response)}
              />
            }
          >
            <RsvpBar onRsvp={(response) => props.onRsvp?.(response)} />
          </If>
        </Section>
      </If>
    </View>
  )
}
