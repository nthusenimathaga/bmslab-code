import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'

/** Ids for a choice that has a description, so the box is named by its label and described by the rest. */
export function choiceIds(id: string, description: ReactNode) {
  const described = Boolean(description)
  return {
    labelId: `${id}-label`,
    descriptionId: `${id}-description`,
    aria: described ? { 'aria-labelledby': `${id}-label`, 'aria-describedby': `${id}-description` } : {},
  }
}

type ChoiceProps = {
  /** The checkbox or radio input itself. */
  control: ReactNode
  label?: ReactNode
  description?: ReactNode
  labelId: string
  descriptionId: string
  className?: string
}

/** The clickable row shared by Checkbox and RadioGroup: the box, then its label and description. */
export function Choice({ control, label, description, labelId, descriptionId, className }: ChoiceProps) {
  const described = Boolean(description)
  return (
    <label className={cn('k-choice', described && 'k-choice--desc', className)}>
      {control}
      {described ? (
        <span>
          <span className="k-choice-label" id={labelId}>
            {label}
          </span>
          <span className="k-help" id={descriptionId}>
            {description}
          </span>
        </span>
      ) : (
        label
      )}
    </label>
  )
}
