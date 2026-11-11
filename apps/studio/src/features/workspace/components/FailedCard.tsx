import { useState } from 'react'
import { api } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { Icon } from '../../../components/Icon'
import type { ChatActions, Of } from '../chat'
import { RunDetailsPopup } from './RunDetailsPopup'

export function FailedCard({ m, on }: { m: Of<'failed'>; on: ChatActions }) {
  const [details, setDetails] = useState(false)
  const [asked, setAsked] = useState(false)
  const help = useAction()
  // A help request with this build attached, so the team sees what failed without being told.
  const getHelp = async () => {
    const sent = await help.run(() => api('/help', { body: { topic: 'build', appId: on.appId, runId: m.runId, message: `${m.title}\n\n${m.text}`, access: true } }))
    if (sent) setAsked(true)
  }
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
        {on.canEdit && !asked && (
          <button className="b b-sm" disabled={help.busy} onClick={getHelp}>
            Get help
          </button>
        )}
        <button className="b bq b-sm" onClick={() => setDetails(true)}>
          See details
        </button>
      </div>
      {asked && (
        <p className="sub" role="status">
          Sent to the BMS Lab team with this build attached. We’ll reply on your Help page and by email.
        </p>
      )}
      {help.error && <p className="sub">{help.error}</p>}
      <p className="sub">No credits were used for the failed attempts.</p>
      {details && <RunDetailsPopup appId={on.appId} runId={m.runId} onClose={() => setDetails(false)} />}
    </div>
  )
}
