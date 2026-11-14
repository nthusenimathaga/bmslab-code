import { useState, type FormEvent, type ReactNode } from 'react'
import { number } from '@bms/shared/numbers'
import { Problem } from '../../components/Problem'
import { useAction } from '../../lib/hooks'
import { Popup } from '../workspace/components/Popup'

/** A share between 0 and 1 as a bar and a percentage. A dash when it is not known. */
export function Meter({ share }: { share: number | null }) {
  if (share === null) return <span className="mut">—</span>
  const percent = Math.round(share * 100)
  return (
    <span className="gauge">
      <span>
        <i className={percent >= 75 ? 'busy' : undefined} style={{ width: `${percent}%` }} />
      </span>
      <span>{percent}%</span>
    </span>
  )
}

export const percent = (share: number | null, digits = 1) => (share === null ? '—' : `${number(share * 100, digits)}%`)

/**
 * A popup that asks for one piece of text before something is done: a reason that goes in
 * the audit log, or a message to a client. It closes itself when the work went through.
 */
export function AskText(props: {
  title: string
  label: string
  note?: ReactNode
  start?: string
  button: string
  danger?: boolean
  onClose: () => void
  onSubmit: (text: string) => Promise<unknown>
}) {
  const [text, setText] = useState(props.start ?? '')
  const action = useAction()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await action.run(() => props.onSubmit(text.trim()))) props.onClose()
  }
  return (
    <Popup title={props.title} slim onClose={props.onClose}>
      <form onSubmit={submit}>
        {props.note && (
          <p className="mut small" style={{ lineHeight: 1.6 }}>
            {props.note}
          </p>
        )}
        <label className="lab">
          {props.label}
          <textarea className="in" rows={4} maxLength={5000} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <Problem>{action.error}</Problem>
        <div className="row end">
          <button type="button" className="b" onClick={props.onClose}>
            Cancel
          </button>
          <button className={`b ${props.danger ? 'bdf' : 'bp'}`} disabled={action.busy || text.trim().length < 3}>
            {props.button}
          </button>
        </div>
      </form>
    </Popup>
  )
}
