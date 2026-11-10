import { useId, type ReactNode } from 'react'
import { cn } from '../foundations/cn'

/** What a row hands to its control, so the row's label names the control and its help describes it. */
export type SettingsRowControl = {
  id: string
  'aria-describedby': string | undefined
}

export type SettingsRowProps = {
  /** The setting's name: "Deposits". */
  label: ReactNode
  /** A quieter line under the label on what the setting does: "Ask for 30% when booking". */
  help?: ReactNode
  /** The id of the control. Made up when left out. */
  id?: string
  className?: string
  /**
   * The control on the right: a `Switch`, a `Select`, a button. Pass a function to have the row's
   * label and help tied to it: `{(control) => <Switch {...control} />}`. A control passed as it is
   * needs the row's `id` as its own, or a name of its own such as `aria-label`.
   */
  children: ReactNode | ((control: SettingsRowControl) => ReactNode)
}

/** One setting in a `SettingsSection`: its label and help on the left, its control on the right. */
export function SettingsRow({ label, help, id, className, children }: SettingsRowProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const helpId = `${controlId}-help`
  const withControl = typeof children === 'function'
  // A label only points at a control the row can be sure has this id.
  const Label = withControl || id !== undefined ? 'label' : 'span'

  return (
    <div className={cn('k-settings-row', className)}>
      <div className="k-settings-row-text">
        <Label className="k-settings-row-label" htmlFor={Label === 'label' ? controlId : undefined}>
          {label}
        </Label>
        {help != null && (
          <span className="k-settings-row-help" id={helpId}>
            {help}
          </span>
        )}
      </div>
      <div className="k-settings-row-control">
        {withControl ? children({ id: controlId, 'aria-describedby': help != null ? helpId : undefined }) : children}
      </div>
    </div>
  )
}
