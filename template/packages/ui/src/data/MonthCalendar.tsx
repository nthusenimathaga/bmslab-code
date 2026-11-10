import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import {
  addDays,
  addMonths,
  dayLabel,
  isoDay,
  monthGrid,
  monthTitle,
  sameMonth,
  startOfMonth,
  weekdayIndex,
  weekdays,
} from './calendarMonth'

export type CalendarEvent = {
  /** The day it falls on: YYYY-MM-DD, or a date and time, which is placed on its South African day. */
  date: string | Date
  /** The short text on the day: "Thandi 10:30". */
  title: string
}

export type MonthCalendarProps<Item extends CalendarEvent = CalendarEvent> = {
  events?: Item[]
  /** Any day of the month to show. Pass it, with `onMonthChange`, to hold the month yourself. */
  month?: string | Date
  /** Defaults to the month of the picked day, or of today. */
  defaultMonth?: string | Date
  /** Called with the first day of the new month, as YYYY-MM-DD. */
  onMonthChange?: (month: string) => void
  /** The picked day. Pass it, with `onSelectedChange`, to hold the pick yourself; null is none. */
  selected?: string | Date | null
  defaultSelected?: string | Date
  /** Called with the picked day, as YYYY-MM-DD. */
  onSelectedChange?: (day: string) => void
  /** Makes each event a button. */
  onEventClick?: (event: Item) => void
  /** How many events a day lists before the rest fold into "+2 more". */
  maxEvents?: number
  /** The day marked as today. Defaults to the current day in South Africa. */
  today?: string | Date
  className?: string
}

const arrowSteps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

/**
 * One month as a grid of days, Monday first, with events on their days. Click a day to pick it.
 * With the keyboard: the arrow keys move by day and week, Home and End go to the ends of the week,
 * Page Up and Page Down change the month, and Enter picks the day.
 */
export function MonthCalendar<Item extends CalendarEvent = CalendarEvent>({
  events = [],
  month,
  defaultMonth,
  onMonthChange,
  selected,
  defaultSelected,
  onSelectedChange,
  onEventClick,
  maxEvents = 2,
  today,
  className,
}: MonthCalendarProps<Item>) {
  const titleId = useId()
  const grid = useRef<HTMLTableElement>(null)
  // Set when the keyboard or a click moved to a day, so focus follows it once the grid is redrawn.
  const focusPending = useRef(false)

  const todayDay = isoDay(today ?? new Date())
  const [ownMonth, setOwnMonth] = useState(() => startOfMonth(isoDay(defaultMonth ?? defaultSelected ?? todayDay)))
  const [ownSelected, setOwnSelected] = useState(() => (defaultSelected ? isoDay(defaultSelected) : null))
  const [focusDay, setFocusDay] = useState<string | null>(null)

  const shown = month !== undefined ? startOfMonth(isoDay(month)) : ownMonth
  const chosen = selected === undefined ? ownSelected : selected === null ? null : isoDay(selected)
  // One day is in the tab order: the one last moved to, else the picked day, else today, else the 1st.
  const tabDay = [focusDay, chosen, todayDay].find((day) => day != null && sameMonth(day, shown)) ?? shown

  const eventsByDay = new Map<string, Item[]>()
  for (const event of events) {
    const day = isoDay(event.date)
    eventsByDay.set(day, [...(eventsByDay.get(day) ?? []), event])
  }

  useEffect(() => {
    if (!focusPending.current) return
    focusPending.current = false
    grid.current?.querySelector<HTMLElement>(`[data-day="${tabDay}"]`)?.focus()
  })

  function showMonth(next: string) {
    if (next === shown) return
    if (month === undefined) setOwnMonth(next)
    onMonthChange?.(next)
  }

  function moveTo(day: string) {
    focusPending.current = true
    setFocusDay(day)
    showMonth(startOfMonth(day))
  }

  function pick(day: string) {
    if (selected === undefined) setOwnSelected(day)
    onSelectedChange?.(day)
    moveTo(day)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    // Only keys pressed on a day, not on an event inside it.
    const day = (event.target as HTMLElement).dataset.day
    if (!day) return
    const step = arrowSteps[event.key]
    let next: string | undefined
    if (step !== undefined) next = addDays(day, step)
    else if (event.key === 'Home') next = addDays(day, -weekdayIndex(day))
    else if (event.key === 'End') next = addDays(day, 6 - weekdayIndex(day))
    else if (event.key === 'PageUp') next = addMonths(day, -1)
    else if (event.key === 'PageDown') next = addMonths(day, 1)
    if (next === undefined) return
    event.preventDefault()
    moveTo(next)
  }

  return (
    <div className={cn('k-card', 'k-cal-card', className)}>
      <div className="k-cal-head">
        <span className="k-cal-title" id={titleId} aria-live="polite">
          {monthTitle(shown)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setFocusDay(todayDay)
            showMonth(startOfMonth(todayDay))
          }}
        >
          Today
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="chevron-left"
          iconOnly
          aria-label="Previous month"
          onClick={() => showMonth(addMonths(shown, -1))}
        />
        <Button
          variant="secondary"
          size="sm"
          icon="chevron"
          iconOnly
          aria-label="Next month"
          onClick={() => showMonth(addMonths(shown, 1))}
        />
      </div>
      <table className="k-cal" role="grid" aria-labelledby={titleId} ref={grid} onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {weekdays.map((weekday) => (
              <th key={weekday.short} scope="col" abbr={weekday.long}>
                {weekday.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(shown).map((week) => (
            <tr key={week[0]?.iso}>
              {week.map((cell) => {
                const dayEvents = eventsByDay.get(cell.iso) ?? []
                const hidden = dayEvents.length - maxEvents
                const noun = dayEvents.length === 1 ? 'event' : 'events'
                const count = dayEvents.length === 0 ? '' : `, ${dayEvents.length} ${noun}`
                return (
                  <td
                    key={cell.iso}
                    className={cell.inMonth ? undefined : 'k-cal-out'}
                    aria-selected={cell.iso === chosen}
                  >
                    <button
                      type="button"
                      className="k-cal-day"
                      data-day={cell.iso}
                      tabIndex={cell.iso === tabDay ? 0 : -1}
                      aria-current={cell.iso === todayDay ? 'date' : undefined}
                      aria-label={`${dayLabel(cell.iso)}${count}`}
                      onClick={() => pick(cell.iso)}
                    >
                      {cell.day}
                    </button>
                    {dayEvents.slice(0, maxEvents).map((event, index) =>
                      onEventClick ? (
                        <button
                          key={index}
                          type="button"
                          className="k-ev"
                          title={event.title}
                          onClick={() => onEventClick(event)}
                        >
                          {event.title}
                        </button>
                      ) : (
                        <span key={index} className="k-ev" title={event.title}>
                          {event.title}
                        </span>
                      ),
                    )}
                    {hidden > 0 && <span className="k-ev-more">+{hidden} more</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
