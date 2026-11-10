import type { ComponentProps } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { Field, useFieldIds, type FieldTextProps } from './Field'
import { describedBy } from './fieldIds'

export type SearchInputProps = Omit<ComponentProps<'input'>, 'type'> &
  FieldTextProps & {
    /** Added to the outer wrapper, the one that holds the label, the input and the help text. */
    className?: string
  }

/**
 * A search box with the search icon inside it. The label is "Search" and is only read out,
 * not drawn; pass `hideLabel={false}` to draw it.
 */
export function SearchInput({
  label = 'Search',
  help,
  error,
  optional,
  hideLabel = true,
  className,
  id,
  ...rest
}: SearchInputProps) {
  const ids = useFieldIds(id)
  const invalid = Boolean(error)

  return (
    <Field
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      <div className={cn('k-group', 'k-group--search', invalid && 'k-group--error')}>
        <span className="k-addon">
          <Icon name="search" />
        </span>
        <input
          {...rest}
          id={ids.id}
          type="search"
          aria-invalid={invalid || rest['aria-invalid']}
          aria-describedby={describedBy(ids, { help, error }, rest['aria-describedby'])}
        />
      </div>
    </Field>
  )
}
