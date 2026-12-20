import { cleanup, keymap, type JSX, signal, Text, token, untracked, View } from "nsh"
import type { RRule, RRuleSet } from "rrule"

import { Button } from "@/components/ui/button"
import { Menu, MenuItem } from "@/components/ui/menu"

import { api, getErrorMessage } from "@/lib/api"
import { type CalendarEvent, type ResponseStatus, withDates } from "@/lib/cal-events"
import { conferenceForCalendar } from "@/lib/conference"
import { eventColorForCalendar } from "@/lib/event-colors"
import {
  addMinutes,
  DEFAULT_DURATION_MINS,
  isAllDay,
  normalizeAllDayRange,
  toAllDay,
  toTimedAtStartOfDay,
} from "@/lib/event-time"
import { getUserResponseStatus, isEventReadonly } from "@/lib/event-utils"
import { lastTimedRange } from "@/lib/last-timed-range"
import { recurrenceToRRuleSet, rruleToRecurrence } from "@/lib/rrule-utils"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

import { MoreHorizIcon } from "@/icons"
import { calendarOf, calendars } from "@/stores/calendar"
import { triggerDelete } from "@/stores/delete"
import { triggerDuplicate } from "@/stores/duplicate"
import { setActiveEventKey } from "@/stores/events"
import { requestSync } from "@/stores/sync"
import { typography } from "@/themes"

import { EventInfo } from "./EventInfo"
import { popupStop, STOP_PLACE } from "./popup-stops"

function OverflowMenu(props: { onDuplicate: () => void; onDelete: () => void }) {
  // The button takes no focus handlers: the watch hears it.
  const stop = popupStop(STOP_PLACE.menu)
  return (
    <View onFocusIn={stop.onFocus} onFocusOut={stop.onBlur}>
      <Menu
        placement="bottom"
        align="end"
        trigger={
          <Button
            variant="ghost"
            size="icon-xs"
            accessibilityLabel="More options"
            viewRef={stop.ref}
          >
            <MoreHorizIcon color={token("foreground")} />
          </Button>
        }
      >
        <MenuItem onSelect={props.onDuplicate} class="justify-between gap-4">
          <Text class={cn(typography.body(), "text-foreground")}>Duplicate event</Text>
          <Text class={cn(typography.caption(), "text-muted-foreground")}>D</Text>
        </MenuItem>
        <MenuItem label="Delete event" destructive onSelect={props.onDelete} />
      </Menu>
    </View>
  )
}

/**
 * The form of one event, edited as a copy and saved when it goes: mount it keyed
 * by the event, so that another event gets a fresh form and this one saves.
 */
export function EditEvent(props: {
  event: CalendarEvent
  autoFocusSummary?: boolean
  onRequestSave: (current: CalendarEvent, original: CalendarEvent) => void
  children?: JSX.Element
}) {
  const original = props.event
  const dirty = signal(original)
  const update = (change: Partial<CalendarEvent>) =>
    dirty.update((event) => ({ ...event, ...change }))

  cleanup(() => {
    const current = untracked(dirty)
    if (JSON.stringify(current) !== JSON.stringify(original)) props.onRequestSave(current, original)
  })

  const isReadonly = () => isEventReadonly(dirty(), calendars())

  // Delete the stored event even if the draft changed calendar or recurrence.
  // A focused field keeps Delete and Backspace for editing text.
  const pressDelete = () => {
    if (!isReadonly()) triggerDelete(original)
  }
  keymap.bind({ delete: pressDelete, backspace: pressDelete }, { when: "notEditing" })

  const remembered = lastTimedRange(() => ({ start: dirty().start, end: dirty().end }))

  // An occurrence's rule lives on its series master, so edit the copy it carries;
  // stores/recurrence.ts applies it to the series on save.
  const changeRecurrence = (rrule: RRule | RRuleSet | null) => {
    const next = rruleToRecurrence(rrule, dirty().start)
    update(dirty().recurringEventId ? { masterRecurrence: next } : { recurrence: next })
  }

  const recurrence = () => {
    const event = dirty()
    const effective = event.recurringEventId ? event.masterRecurrence : event.recurrence
    return effective ? recurrenceToRRuleSet(effective) : null
  }

  const responseStatus = () => getUserResponseStatus(dirty(), calendars())

  const rsvp = async (response: ResponseStatus) => {
    try {
      await api.events.rsvp(dirty(), response)
      void requestSync()
      setActiveEventKey(null)
    } catch (error) {
      toast.error("Failed to respond to invite", {
        description: getErrorMessage(error, "Failed to respond to invite"),
      })
      console.error("rsvp failed:", error)
    }
  }

  const changeAllDay = (checked: boolean) => {
    const { start, end } = dirty()
    if (checked) {
      const allDayStart = toAllDay(start)
      const { end: allDayEnd } = normalizeAllDayRange(allDayStart, toAllDay(end))
      dirty.set(withDates(dirty(), allDayStart, allDayEnd))
      return
    }
    const timedStart = isAllDay(start) ? toTimedAtStartOfDay(start) : start
    const last = remembered()
    dirty.set(
      withDates(
        dirty(),
        last?.start ?? timedStart,
        last?.end ?? addMinutes(timedStart, DEFAULT_DURATION_MINS),
      ),
    )
  }

  return (
    <View class="grow px-2 py-2">
      <View class="flex-row justify-end pb-1">
        {props.children}
        <If when={!isReadonly()}>
          <OverflowMenu onDuplicate={() => triggerDuplicate(dirty())} onDelete={pressDelete} />
        </If>
      </View>

      <EventInfo
        readonly={isReadonly()}
        autoFocusSummary={props.autoFocusSummary}
        summary={dirty().summary}
        onChangeSummary={(summary) => update({ summary })}
        description={dirty().description}
        onDescriptionChange={(description) => update({ description: description || null })}
        start={dirty().start}
        end={dirty().end}
        onChangeDateTime={({ start, end }) => dirty.set(withDates(dirty(), start, end))}
        availability={dirty().availability}
        onAvailabilityChange={(availability) => update({ availability })}
        allDay={isAllDay(dirty().start)}
        onAllDayChange={changeAllDay}
        location={dirty().location}
        onLocationChange={(location) => update({ location: location || null })}
        url={dirty().url}
        onUrlChange={(url) => update({ url: url || null })}
        calendar={calendarOf(dirty().calendarSlug)}
        onCalendarChange={(slug) => {
          const calendar = calendarOf(slug)
          update({
            calendarSlug: slug,
            conference: conferenceForCalendar(dirty().conference, calendar),
            color: eventColorForCalendar(dirty().color, calendar),
          })
        }}
        color={dirty().color}
        onColorChange={(color) => update({ color })}
        organizer={dirty().organizer}
        attendees={dirty().attendees}
        onAttendeesChange={(attendees) => update({ attendees })}
        conference={dirty().conference}
        onConferenceChange={(conference) => update({ conference })}
        recurrence={recurrence()}
        onRecurrenceChange={changeRecurrence}
        reminders={dirty().reminders}
        onReminderAdd={(mins) => {
          if (!dirty().reminders.includes(mins)) update({ reminders: [...dirty().reminders, mins] })
        }}
        onReminderRemove={(mins) =>
          update({ reminders: dirty().reminders.filter((other) => other !== mins) })
        }
        onRsvp={responseStatus() !== null ? rsvp : undefined}
        userResponseStatus={responseStatus()}
        isPendingInvite={responseStatus() === "needs-action"}
        onClose={() => setActiveEventKey(null)}
      />
    </View>
  )
}
