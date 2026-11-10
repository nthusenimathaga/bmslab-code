import type { ReactNode } from 'react'

/** The ids that tie a control to its label, its help text and its error message. */
export type FieldIds = { id: string; labelId: string; helpId: string; errorId: string }

/** Every id is derived from the control's id, so `Field` needs only `htmlFor` to agree with the control. */
export function fieldIds(id: string): FieldIds {
  return { id, labelId: `${id}-label`, helpId: `${id}-help`, errorId: `${id}-error` }
}

/**
 * The `aria-describedby` value for a control inside a `Field`: the error when there is one,
 * otherwise the help text, after any ids the caller already set.
 */
export function describedBy(
  ids: FieldIds,
  field: { help?: ReactNode; error?: ReactNode },
  existing?: string,
): string | undefined {
  const own = field.error ? ids.errorId : field.help ? ids.helpId : undefined
  return [existing, own].filter(Boolean).join(' ') || undefined
}
