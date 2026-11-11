import { useState } from 'react'
import { Icon } from '../../../components/Icon'
import type { ChatActions, Of } from '../chat'
import { RunDetailsPopup } from './RunDetailsPopup'

export function FailedCard({ m, on }: { m: Of<'failed'>; on: ChatActions }) {
  const [details, setDetails] = useState(false)
  return (
    <div className="failed" data-kind="failed" data-role="assistant">
      <div className="what">
        <Icon name="warning" />
        <span>
          <b>{m.title}</b>
          <small>{m.text}</small>
        </span>
      </div>
      <div className="row wrap">
        {m.open && on.canEdit && (
          <button className="b bp b-sm" disabled={on.busy} onClick={() => on.retry(m.runId)}>
            Try again
          </button>
        )}
        <button className="b bq b-sm" onClick={() => setDetails(true)}>
          See details
        </button>
      </div>
      <p className="sub">No credits were used for the failed attempts.</p>
      {details && <RunDetailsPopup appId={on.appId} runId={m.runId} onClose={() => setDetails(false)} />}
    </div>
  )
}
