import { useId, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { cn } from '../foundations/cn'

type NativeButtonProps = Omit<
  ComponentProps<'button'>,
  'children' | 'role' | 'type' | 'name' | 'value' | 'onChange' | 'defaultChecked' | 'aria-checked'
>

export type SwitchProps = NativeButtonProps & {
  /** The text beside the switch. Without it, name the switch with `aria-label`. */
  label?: ReactNode
  /** A second, quieter line under the label. */
  description?: ReactNode
  /** On or off, when the parent holds it. Leave out, with `defaultChecked`, to let the switch hold it. */
  checked?: boolean
  defaultChecked?: boolean
  onChange?: (checked: boolean) => void
  /** With a name the switch is sent with its form, like a checkbox: `value` when on, nothing when off. */
  name?: string
  value?: string
  /** Added to the outer row, the one that holds the switch and its text. */
  className?: string
}

/** An on/off setting that takes effect straight away. */
export function Switch({
  label,
  description,
  checked,
  defaultChecked = false,
  onChange,
  name,
  value = 'on',
  className,
  id,
  onClick,
  ...rest
}: SwitchProps) {
  const generatedId = useId()
  const switchId = id ?? generatedId
  const descriptionId = `${switchId}-description`
  const [held, setHeld] = useState(defaultChecked)
  const on = checked ?? held

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event)
    if (event.defaultPrevented) return
    if (checked === undefined) setHeld(!on)
    onChange?.(!on)
  }

  return (
    <div className={cn('k-switch-row', className)}>
      <button
        aria-describedby={description ? descriptionId : undefined}
        {...rest}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={on}
        className="k-switch"
        onClick={toggle}
      >
        <span />
      </button>
      {name && on && !rest.disabled && <input type="hidden" name={name} value={value} />}
      {(label != null || description != null) && (
        <span>
          {/* Clicking a label that points at a button presses the button, so the text toggles too. */}
          {label != null && (
            <label className="k-switch-label" htmlFor={switchId}>
              {label}
            </label>
          )}
          {description && (
            <span className="k-help" id={descriptionId}>
              {description}
            </span>
          )}
        </span>
      )}
    </div>
  )
}
