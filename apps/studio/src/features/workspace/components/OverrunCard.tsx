import { useState } from 'react'
import { credits } from '../../../lib/format'
import type { ChatActions, Of } from '../chat'
import { OverrunPopup } from './OverrunPopup'

const chose = (m: Of<'overrun'>) =>
  m.choice === 'approve'
    ? `You approved ${credits(m.needs)} more credits.`
    : m.choice === 'simple'
      ? `You chose to keep it simple, within the planned ${credits(m.planned)} credits.`
      : 'You stopped this step here.'

export function OverrunCard({ m, on }: { m: Of<'overrun'>; on: ChatActions }) {
  const [deciding, setDeciding] = useState(false)
  return (
    <div className="vcard" data-kind="overrun" data-role="assistant">
      <span>
        <b>{m.title}</b>
        <small>{m.choice ? chose(m) : `Paused. It needs about ${credits(m.needs)} more credits.`}</small>
      </span>
      {!m.choice && on.canEdit && (
        <button className="b b-xs" onClick={() => setDeciding(true)}>
          Decide
        </button>
      )}
      {deciding && <OverrunPopup m={m} on={on} onClose={() => setDeciding(false)} />}
    </div>
  )
}
