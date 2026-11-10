import { useId, type ComponentProps, type ReactNode } from 'react'
import { Choice, choiceIds } from './Choice'

export type CheckboxProps = Omit<ComponentProps<'input'>, 'type' | 'children'> & {
  /** The text beside the box. Without it, name the box with `aria-label`. */
  label?: ReactNode
  /** A second, quieter line under the label. */
  description?: ReactNode
  /** Added to the outer row, the one that holds the box and its text. */
  className?: string
}

export function Checkbox({ label, description, className, ...rest }: CheckboxProps) {
  const ids = choiceIds(useId(), description)
  return (
    <Choice
      label={label}
      description={description}
      labelId={ids.labelId}
      descriptionId={ids.descriptionId}
      className={className}
      control={<input {...ids.aria} {...rest} type="checkbox" className="k-check" />}
    />
  )
}
