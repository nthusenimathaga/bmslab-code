import { useState } from 'react'

type TextValueOptions<T> = {
  value: T | null | undefined
  defaultValue: T | null | undefined
  onChange: ((value: T | null) => void) | undefined
  /** Read what is typed. Null when it is empty or not valid. */
  read: (text: string) => T | null
  /** Write a value the way a person would type it. */
  write: (value: T) => string
  /** Called when the parent swaps in a value that is not what the text says. */
  onReplace?: (value: T | null) => void
}

/**
 * The text in an input whose value is something parsed from it: cents, an ISO date, a phone number.
 * The field keeps the text as typed, the parent sees only the parsed value, or null while the
 * text is not valid yet.
 */
export function useTextValue<T extends string | number>({
  value,
  defaultValue,
  onChange,
  read,
  write,
  onReplace,
}: TextValueOptions<T>) {
  const [text, setText] = useState(() => {
    const start = value ?? defaultValue
    return start == null ? '' : write(start)
  })
  const [seen, setSeen] = useState(value)
  const [left, setLeft] = useState(false)

  // The parent changed the value. If the text already says the same, leave the text as typed:
  // otherwise half-typed input would be rewritten under the cursor.
  if (value !== undefined && !Object.is(value, seen)) {
    setSeen(value)
    if (!Object.is(value, read(text))) {
      setText(value === null ? '' : write(value))
      onReplace?.(value)
    }
  }

  const parsed = read(text)

  /** Take new text. `readNext` is for when the way of reading changes with it, such as another country. */
  function type(next: string, readNext: (text: string) => T | null = read) {
    const after = readNext(next)
    setText(next)
    if (!Object.is(after, parsed)) onChange?.(after)
  }

  /** The field was left: from now on it may show its own error, and valid text is tidied up. */
  function leave() {
    setLeft(true)
    if (parsed !== null) setText(write(parsed))
  }

  return { text, setText, parsed, left, type, leave }
}

/** A value the parent may hold (`value`) or leave to the component (`defaultValue`). */
export function useControlled<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (value: T) => void,
): [T, (next: T) => void] {
  const [held, setHeld] = useState(defaultValue)
  const current = value !== undefined ? value : held
  function set(next: T) {
    if (value === undefined) setHeld(next)
    onChange?.(next)
  }
  return [current, set]
}
