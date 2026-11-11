import type { BriefOption } from '@bms/shared/brief'
import { Icon } from './Icon'

type OptionCardsProps = {
  options: BriefOption[]
  multi: boolean
  picked: string[]
  disabled?: boolean
  onPick: (picked: string[]) => void
}

/**
 * The answers offered with a question, as cards: a name and what choosing it means.
 * `picked` holds the labels chosen so far; with `multi` several can be, otherwise one.
 */
export function OptionCards(props: OptionCardsProps) {
  const toggle = (label: string) =>
    props.onPick(props.multi ? (props.picked.includes(label) ? props.picked.filter((l) => l !== label) : [...props.picked, label]) : [label])

  return (
    <div className="cards" role={props.multi ? 'group' : 'radiogroup'} aria-label="Answers">
      {props.options.map((option) => (
        <button
          key={option.label}
          type="button"
          role={props.multi ? 'checkbox' : 'radio'}
          aria-checked={props.picked.includes(option.label)}
          disabled={props.disabled}
          onClick={() => toggle(option.label)}
        >
          <span className={`box${props.multi ? '' : ' round'}`}>
            <Icon name="check" size={11} stroke={3.5} />
          </span>
          <span>
            <b>{option.label}</b>
            {option.description && <small>{option.description}</small>}
          </span>
        </button>
      ))}
    </div>
  )
}
