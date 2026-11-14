import { useState } from 'react'
import type { ChatActions, Of } from '../chat'
import { OverrunPopup } from './OverrunPopup'

const chose = (m: Of<'overrun'>) =>
  m.choice === 'approve'
    ? m.limit
      ? 'You carried on.'
      : 'You chose to finish it in full.'
    : m.choice === 'simple'
      ? 'You chose to keep it simple.'
      : 'You stopped this build step.'

export function OverrunCard({ m, on }: { m: Of<'overrun'>; on: ChatActions }) {
  const [deciding, setDeciding] = useState(false)
  return (
    <div className="vcard" data-kind="overrun" data-role="assistant">
      <span>
        <b>{m.title}</b>
        <small>{m.choice ? chose(m) : m.limit ? 'Paused at your build usage limit.' : 'Paused. This build step is bigger than planned.'}</small>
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
