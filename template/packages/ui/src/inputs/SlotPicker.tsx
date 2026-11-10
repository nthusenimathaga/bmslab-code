import { useState, type KeyboardEvent } from 'react'
import { Field, useFieldIds, type FieldTextProps } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'
import { cn } from '../foundations/cn'
import { dateWords } from '../formats/dates'
import { useControlled } from './useTextValue'

export type SlotDay = {
  /** The day, as YYYY-MM-DD. */
  date: string
  /** The start times on offer that day, as HH:MM. */
  times: string[]
  /** The times already booked. They are drawn struck through and cannot be chosen. */
  taken?: string[]
}

/** A chosen booking slot: a day (YYYY-MM-DD) and a start time (HH:MM). */
export type Slot = { date: string; time: string }

export type SlotPickerProps = FieldTextProps & {
  /** The days to choose from, in order, each with its times. */
  days: SlotDay[]
  /** The chosen slot, when the parent holds it. Null until a time is chosen. */
  value?: Slot | null
  defaultValue?: Slot | null
  onChange?: (value: Slot | null) => void
  /** Called when another day is opened, for instance to load that day's times. */
  onDayChange?: (date: string) => void
  /** The length of the booking in minutes, added to the line that confirms the choice. */
  duration?: number
  /** The form field name. The slot is posted as 2026-11-14T10:30. */
  name?: string
  disabled?: boolean
  required?: boolean
  id?: string
  className?: string
}

/**
 * Arrow keys in a set of radio buttons. Left and right step through them; up and down stay in
 * the same column when the buttons wrap onto several rows. Buttons that are off are skipped.
 */
function onRadioKeys(event: KeyboardEvent<HTMLDivElement>) {
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'))
  const from = document.activeElement as HTMLButtonElement
  const at = buttons.indexOf(from)
  if (at < 0) return

  const oneRow = buttons.every((button) => button.offsetTop === from.offsetTop)
  const column = buttons.filter((button) => button.offsetLeft === from.offsetLeft)
  const row = column.indexOf(from)
  const next = buttons[(at + 1) % buttons.length]
  const previous = buttons[(at - 1 + buttons.length) % buttons.length]

  let to: HTMLButtonElement | undefined
  if (event.key === 'ArrowRight') to = next
  else if (event.key === 'ArrowLeft') to = previous
  else if (event.key === 'ArrowDown') to = oneRow ? next : column[row + 1]
  else if (event.key === 'ArrowUp') to = oneRow ? previous : column[row - 1]
  else if (event.key === 'Home') to = buttons[0]
  else if (event.key === 'End') to = buttons[buttons.length - 1]
  else return

  event.preventDefault()
  // As with native radios, moving onto an option chooses it.
  to?.focus()
  to?.click()
}

/** Pick a day, then one of that day's free times. Taken times are shown but cannot be chosen. */
export function SlotPicker({
  label,
  help,
  error,
  optional,
  hideLabel,
  days,
  value,
  defaultValue = null,
  onChange,
  onDayChange,
  duration,
  name,
  disabled,
  required,
  id,
  className,
}: SlotPickerProps) {
  const ids = useFieldIds(id)
  const [slot, setSlot] = useControlled(value, defaultValue, onChange)
  const [openDate, setOpenDate] = useState(slot?.date ?? days[0]?.date)
  const [seenDate, setSeenDate] = useState(slot?.date)

  // When the chosen slot moves to another day from outside, open that day.
  if (slot?.date !== seenDate) {
    setSeenDate(slot?.date)
    if (slot) setOpenDate(slot.date)
  }

  const day = days.find((d) => d.date === openDate) ?? days[0]
  const isFree = (d: SlotDay, time: string) => d.times.includes(time) && !d.taken?.includes(time)

  function openDay(next: SlotDay) {
    if (next.date === day?.date) return
    setOpenDate(next.date)
    onDayChange?.(next.date)
    // Keep the chosen time when the new day offers it too. Otherwise nothing is chosen yet.
    if (slot) setSlot(isFree(next, slot.time) ? { date: next.date, time: slot.time } : null)
  }

  const chosenTime = slot && day && slot.date === day.date ? slot.time : undefined
  const firstFree = day?.times.find((time) => isFree(day, time))
  const words = slot ? dateWords(slot.date) : null
  const summary =
    slot && words
      ? `${words.weekday} ${words.day} ${words.month} at ${slot.time}${duration ? ` · ${duration} min` : ''}`
      : undefined
  const note = summary ?? help

  return (
    <Field
      group
      label={label}
      help={note}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      <div
        id={ids.id}
        role="group"
        className="k-slot-picker"
        aria-labelledby={label != null ? ids.labelId : undefined}
        aria-describedby={describedBy(ids, { help: note, error })}
      >
        <div className="k-days" role="radiogroup" aria-label="Day" onKeyDown={onRadioKeys}>
          {days.map((d) => {
            const w = dateWords(d.date)
            const open = d.date === day?.date
            return (
              <button
                key={d.date}
                type="button"
                role="radio"
                className="k-day"
                aria-checked={open}
                aria-label={w ? `${w.weekday} ${w.day} ${w.month}` : d.date}
                tabIndex={open ? 0 : -1}
                disabled={disabled}
                onClick={() => openDay(d)}
              >
                <span className="k-day-w">{w?.weekday}</span>
                <span className="k-day-n">{w?.day ?? d.date}</span>
              </button>
            )
          })}
        </div>
        {day && day.times.length > 0 ? (
          <div
            className="k-slots"
            role="radiogroup"
            aria-label="Time"
            aria-required={required}
            aria-invalid={error ? true : undefined}
            onKeyDown={onRadioKeys}
          >
            {day.times.map((time) => {
              const taken = !isFree(day, time)
              return (
                <button
                  key={time}
                  type="button"
                  role="radio"
                  className={cn('k-slot', taken && 'k-slot--taken')}
                  aria-checked={time === chosenTime}
                  aria-label={taken ? `${time}, taken` : undefined}
                  // One stop in the tab order: the chosen time, or the first free one.
                  tabIndex={time === (chosenTime ?? firstFree) ? 0 : -1}
                  disabled={disabled || taken}
                  onClick={() => setSlot({ date: day.date, time })}
                >
                  {time}
                </button>
              )
            })}
          </div>
        ) : (
          <span className="k-help">No times on this day</span>
        )}
      </div>
      {name && <input type="hidden" name={name} value={slot ? `${slot.date}T${slot.time}` : ''} disabled={disabled} />}
    </Field>
  )
}
