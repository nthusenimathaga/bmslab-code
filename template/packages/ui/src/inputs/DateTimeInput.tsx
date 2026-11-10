import { Icon } from '../foundations/Icon'
import {
  formatDate,
  formatDateTyping,
  formatTimeTyping,
  minutesToTime,
  parseDate,
  parseTime,
} from '../formats/dates'
import { ValueInput, type ValueInputProps, type ValueShape } from './ValueInput'

export type DateInputProps = ValueInputProps<string> & {
  /** The earliest day allowed, as YYYY-MM-DD. */
  min?: string
  /** The latest day allowed, as YYYY-MM-DD. */
  max?: string
}

/** A date typed as DD/MM/YYYY. The value is the ISO form, YYYY-MM-DD. The slashes are added as the digits are typed. */
export function DateInput({ min, max, ...rest }: DateInputProps) {
  const tooEarly = (iso: string) => min !== undefined && iso < min
  const tooLate = (iso: string) => max !== undefined && iso > max

  const shape: ValueShape<string> = {
    read: (text) => {
      const iso = parseDate(text)
      return iso === null || tooEarly(iso) || tooLate(iso) ? null : iso
    },
    write: formatDate,
    typing: formatDateTyping,
    problem: (text) => {
      const iso = parseDate(text)
      if (iso === null) return 'Write the date as DD/MM/YYYY, like 14/11/2026'
      return tooEarly(iso) ? `Choose ${formatDate(min!)} or later` : `Choose ${formatDate(max!)} or earlier`
    },
    after: (
      <span className="k-addon">
        <Icon name="calendar" />
      </span>
    ),
  }
  return <ValueInput inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10} {...rest} shape={shape} />
}

export type TimeInputProps = ValueInputProps<string> & {
  /** The earliest time allowed, as HH:MM. */
  min?: string
  /** The latest time allowed, as HH:MM. */
  max?: string
}

/** A time on the 24-hour clock. The value is HH:MM, so 8:30 becomes 08:30. The colon is added as the digits are typed. */
export function TimeInput({ min, max, ...rest }: TimeInputProps) {
  const earliest = (min !== undefined ? parseTime(min) : null) ?? 0
  const latest = (max !== undefined ? parseTime(max) : null) ?? 24 * 60

  const shape: ValueShape<string> = {
    read: (text) => {
      const minutes = parseTime(text)
      return minutes === null || minutes < earliest || minutes > latest ? null : minutesToTime(minutes)
    },
    write: (time) => time,
    typing: formatTimeTyping,
    problem: (text) => {
      const minutes = parseTime(text)
      if (minutes === null) return 'Write the time on the 24-hour clock, like 14:30'
      return minutes < earliest ? `Choose ${min} or later` : `Choose ${max} or earlier`
    },
    after: (
      <span className="k-addon">
        <Icon name="clock" />
      </span>
    ),
  }
  return <ValueInput inputMode="numeric" placeholder="HH:MM" maxLength={5} {...rest} shape={shape} />
}
