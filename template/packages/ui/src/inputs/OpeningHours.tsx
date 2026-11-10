import { useState } from 'react'
import { useFieldIds, type FieldTextProps } from '../atoms/Field'
import { Switch } from '../atoms/Switch'
import { formatTimeTyping, minutesToTime, parseTime } from '../formats/dates'
import { Compound } from './Compound'
import { useControlled, useTextValue } from './useTextValue'

export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

export type Weekday = (typeof weekdays)[number]

/** One day's hours. The times are HH:MM and are kept while the day is closed, so reopening brings them back. */
export type DayHours = { open: boolean; from: string; to: string }

/** A week of opening hours, one entry per day. */
export type OpeningHoursValue = Record<Weekday, DayHours>

/** The week the design board shows: weekdays from 08:00, late on Thursday and Friday, a short Saturday, closed on Sunday. */
export const defaultOpeningHours: OpeningHoursValue = {
  mon: { open: true, from: '08:00', to: '17:00' },
  tue: { open: true, from: '08:00', to: '17:00' },
  wed: { open: true, from: '08:00', to: '17:00' },
  thu: { open: true, from: '08:00', to: '19:00' },
  fri: { open: true, from: '08:00', to: '19:00' },
  sat: { open: true, from: '08:00', to: '14:00' },
  sun: { open: false, from: '09:00', to: '13:00' },
}

const dayNames: Record<Weekday, { short: string; long: string }> = {
  mon: { short: 'Mon', long: 'Monday' },
  tue: { short: 'Tue', long: 'Tuesday' },
  wed: { short: 'Wed', long: 'Wednesday' },
  thu: { short: 'Thu', long: 'Thursday' },
  fri: { short: 'Fri', long: 'Friday' },
  sat: { short: 'Sat', long: 'Saturday' },
  sun: { short: 'Sun', long: 'Sunday' },
}

export type OpeningHoursProps = FieldTextProps & {
  value?: OpeningHoursValue
  defaultValue?: OpeningHoursValue
  onChange?: (value: OpeningHoursValue) => void
  /** The form field name. The week is posted as JSON. */
  name?: string
  disabled?: boolean
  /** Taken so every input accepts the same props. The week always has a value. */
  required?: boolean
  id?: string
  className?: string
}

function readTime(text: string): string | null {
  const minutes = parseTime(text)
  return minutes === null ? null : minutesToTime(minutes)
}

type HoursTimeProps = {
  label: string
  value: string
  onChange: (time: string) => void
  onLeave: () => void
  /** The id of the row's error message, while it is showing. */
  errorId: string | undefined
  disabled?: boolean
}

/** One of a day's two times. Text that is not a time is put back to the last good time when the box is left. */
function HoursTime({ label, value, onChange, onLeave, errorId, disabled }: HoursTimeProps) {
  const field = useTextValue<string>({
    value,
    defaultValue: undefined,
    onChange: (time) => {
      if (time !== null) onChange(time)
    },
    read: readTime,
    write: (time) => time,
  })

  return (
    <input
      className="k-hours-time"
      inputMode="numeric"
      maxLength={5}
      aria-label={label}
      aria-invalid={errorId ? true : undefined}
      aria-describedby={errorId}
      disabled={disabled}
      value={field.text}
      onChange={(event) => field.type(formatTimeTyping(event.target.value))}
      onBlur={() => {
        if (field.parsed === null) field.setText(value)
        else field.leave()
        onLeave()
      }}
    />
  )
}

/** A week of opening hours: a switch per day, and the opening and closing time of each open day. */
export function OpeningHours({
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue = defaultOpeningHours,
  onChange,
  name,
  disabled,
  id,
  className,
}: OpeningHoursProps) {
  const ids = useFieldIds(id)
  const [hours, setHours] = useControlled(value, defaultValue, onChange)
  const [left, setLeft] = useState<Partial<Record<Weekday, boolean>>>({})
  const set = (day: Weekday, part: Partial<DayHours>) => setHours({ ...hours, [day]: { ...hours[day], ...part } })

  return (
    <Compound
      id={ids.id}
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      name={name}
      value={hours}
      disabled={disabled}
      className={className}
      groupClassName="k-hours"
    >
      {weekdays.map((day) => {
        const { open, from, to } = hours[day]
        const names = dayNames[day]
        const backwards = open && (parseTime(to) ?? 0) <= (parseTime(from) ?? 0)
        const wrong = backwards && Boolean(left[day])
        const errorId = `${ids.id}-${day}-error`
        const time = {
          errorId: wrong ? errorId : undefined,
          disabled,
          onLeave: () => setLeft({ ...left, [day]: true }),
        }

        return (
          <div key={day} className="k-hours-row" role="group" aria-label={names.long}>
            <Switch
              aria-label={`Open ${names.short}`}
              checked={open}
              onChange={(next) => set(day, { open: next })}
              disabled={disabled}
            />
            <span className="k-hours-day">{names.short}</span>
            {open ? (
              <>
                <HoursTime {...time} label={`${names.long} opens at`} value={from} onChange={(t) => set(day, { from: t })} />
                <span aria-hidden="true">–</span>
                <HoursTime {...time} label={`${names.long} closes at`} value={to} onChange={(t) => set(day, { to: t })} />
              </>
            ) : (
              <span className="k-hours-closed">Closed</span>
            )}
            {wrong && (
              <span className="k-err" id={errorId}>
                Closing time must be after opening time
              </span>
            )}
          </div>
        )
      })}
    </Compound>
  )
}
