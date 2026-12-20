import { computed, linkedSignal, resource, Text, untracked, View } from "nsh"
import type { CommandEntry, CommandItem } from "nsh/base"

import { Command } from "@/components/ui/command"
import { Dialog } from "@/components/ui/dialog"

import { api } from "@/lib/api"
import { eventKey, type CalendarEvent } from "@/lib/cal-events"
import { eventPaint } from "@/lib/event-paint"
import { formatShortDate, formatTime, isAllDay } from "@/lib/event-time"
import { getUserResponseStatus } from "@/lib/event-utils"
import { prepareSearchResults } from "@/lib/search-results"
import { cn } from "@/lib/utils"

import { jumpToEvent } from "@/stores/agenda"
import { calendarOf, calendars, visibleSlugs } from "@/stores/calendar"
import { searchOpen, setSearchOpen } from "@/stores/commands"
import { timeFormat } from "@/stores/settings"
import { typography } from "@/themes"

const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2

const whenOf = (event: CalendarEvent) =>
  isAllDay(event.start)
    ? formatShortDate(event.start)
    : `${formatShortDate(event.start)} · ${formatTime(event.start, timeFormat())}`

function ResultRow(props: { event: CalendarEvent | undefined }) {
  const paint = () => {
    const event = props.event
    return eventPaint(event?.color ?? (event && calendarOf(event.calendarSlug)?.color) ?? null)
  }
  const rsvp = () => (props.event ? getUserResponseStatus(props.event, calendars()) : null)
  const faded = () => rsvp() === "declined" || rsvp() === "needs-action"
  return (
    <View class={cn("flex-row items-stretch gap-2", faded() && "opacity-50")}>
      <View class="w-[3px] shrink-0" style={{ backgroundColor: paint().color }} />
      <View class="flex-1 min-w-0">
        <Text
          class={cn(
            typography.body(),
            "font-medium text-popover-foreground group-focus:text-accent-foreground truncate",
            rsvp() === "declined" && "line-through",
          )}
        >
          {props.event?.summary ?? ""}
        </Text>
        <Text class={cn(typography.caption(), "text-muted-foreground")}>
          {props.event ? whenOf(props.event) : ""}
        </Text>
      </View>
    </View>
  )
}

export function SearchPalette() {
  const query = linkedSignal(() => {
    searchOpen()
    return ""
  })
  const hasQuery = () => query().length >= MIN_QUERY_LENGTH

  const request = computed(() => {
    if (!searchOpen() || !hasQuery()) return null
    const calendarSlugs = visibleSlugs()
    return calendarSlugs.length ? { query: query(), calendarSlugs } : null
  })
  const search = resource(request, async (params, { signal }) => {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, DEBOUNCE_MS)
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer)
          resolve()
        },
        { once: true },
      )
    })
    if (signal.aborted) return []
    return prepareSearchResults(await api.events.search(params))
  })
  // A resource keeps its previous value during refresh. Only the current
  // query's results should be selectable, even during the debounce.
  const results = () => (request() && search.state() === "ready" ? (search() ?? []) : [])

  const items = computed((): CommandItem[] =>
    results().map((event) => ({ id: eventKey(event), label: event.summary ?? "" })),
  )

  const eventOf = (entry: CommandEntry) => results().find((e) => eventKey(e) === entry.id)

  const select = (id: string) => {
    const event = untracked(results).find((candidate) => eventKey(candidate) === id)
    setSearchOpen(false)
    if (event) void jumpToEvent(event)
  }

  return (
    <Dialog
      open={searchOpen()}
      onOpenChange={setSearchOpen}
      showCloseButton={false}
      class="mt-5 mb-auto w-[672px] gap-0 overflow-hidden border-0 p-0"
    >
      <Command
        items={items()}
        query={query()}
        onQueryChange={(event) => query.set(event.query)}
        filterable={false}
        loading={search.loading()}
        testID="search-events"
        placeholder="Search your events..."
        accessibilityLabel="Search events"
        searchAccessibilityLabel="Search visible calendars for an event"
        searchBarClass={cn("h-12", (!hasQuery() || search.loading()) && "border-b-0")}
        searchClass={typography.bodyLg()}
        listClass={cn("max-h-[400px] p-0", !hasQuery() && "max-h-0")}
        itemClass="rounded-none px-3 py-1.5"
        onCancel={() => setSearchOpen(false)}
        onSelect={(event) => select(event.id)}
        searchSuffix={
          <If when={search.loading()}>
            <Text class={cn(typography.caption(), "text-muted-foreground")}>Searching…</Text>
          </If>
        }
        renderItem={(entry) => <ResultRow event={eventOf(entry)} />}
        empty={
          <If when={hasQuery()}>
            <Text class={cn(typography.body(), "py-6 text-center text-muted-foreground")}>
              {search.state() === "errored" ? "Couldn’t search events." : "No events found."}
            </Text>
          </If>
        }
      />
    </Dialog>
  )
}
