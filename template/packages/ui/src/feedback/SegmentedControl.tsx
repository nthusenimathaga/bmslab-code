import type { KeyboardEvent } from 'react'
import { cn } from '../foundations/cn'
import { moveForKey, stepIndex } from './stepIndex'

export type SegmentOption<T extends string = string> = {
  value: T
  label: string
}

export type SegmentedControlProps<T extends string = string> = {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Says what is being chosen, for screen readers: "Calendar range". */
  'aria-label': string
  className?: string
}

/**
 * A short row of choices where one is always on, such as Day, Week, Month. It changes how the same
 * content is shown; for separate sections use `Tabs`. Arrow keys move the choice.
 */
export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  'aria-label': label,
  className,
}: SegmentedControlProps<T>) {
  // One option is always reachable with the Tab key, even when `value` matches none of them.
  const reachable = options.some((option) => option.value === value) ? value : options[0]?.value

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const move = moveForKey(event.key, 'both')
    if (!move) return
    event.preventDefault()
    const current = options.findIndex((option) => option.value === reachable)
    const next = stepIndex(current, options.length, move)
    const option = options[next]
    if (!option) return
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
    onChange(option.value)
  }

  return (
    <div role="radiogroup" aria-label={label} className={cn('k-seg', className)} onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === reachable ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
