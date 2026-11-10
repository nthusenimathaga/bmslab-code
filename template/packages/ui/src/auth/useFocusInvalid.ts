import { useEffect, useRef, useState } from 'react'

/**
 * For a form that checks its own fields. Give `form` to the `<form>` and call `fail()` when a submit
 * does not pass: once the messages are drawn, focus moves to the first field marked invalid, so a
 * screen reader reads its message out.
 */
export function useFocusInvalid() {
  const form = useRef<HTMLFormElement>(null)
  const [failures, setFailures] = useState(0)

  useEffect(() => {
    if (failures > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [failures])

  return { form, fail: () => setFailures((count) => count + 1) }
}
