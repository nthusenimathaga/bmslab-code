import type { RunDetails } from '@bms/shared/workspace'
import { useEffect, useState } from 'react'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { Popup } from './Popup'

/** The checks a run went through, and what the failing ones printed. */
export function RunDetailsPopup(props: { appId: string; runId: string; onClose: () => void }) {
  const [run, setRun] = useState<RunDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<RunDetails>(`/apps/${props.appId}/runs/${props.runId}`).then(setRun, (err: unknown) =>
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.'),
    )
  }, [props.appId, props.runId])

  return (
    <Popup title={run?.title ?? 'Safety Checks'} onClose={props.onClose}>
      {run?.summary && (
        <p className="mut" style={{ marginTop: 6, lineHeight: 1.55 }}>
          {run.summary}
        </p>
      )}
      {!run && !error && (
        <p className="mut" style={{ marginTop: 12 }}>
          Loading safety checks…
        </p>
      )}
      {run && (
        <ul className="gates">
          {run.gates.map((gate) => (
            <li key={gate.id}>
              <div className="row between">
                <span>{gate.name}</span>
                <span className={gate.ok ? 'ok' : 'bad'}>{gate.ok ? 'Passed' : 'Failed'}</span>
              </div>
              {!gate.ok && gate.detail && (
                <pre className="out" tabIndex={0}>
                  {gate.detail}
                </pre>
              )}
            </li>
          ))}
          {!run.gates.length && <li className="mut">No checks ran.</li>}
        </ul>
      )}
      <div style={{ marginTop: 16 }}>
        <Problem>{error}</Problem>
      </div>
      <div className="row end" style={{ marginTop: 20 }}>
        <button className="b" onClick={props.onClose}>
          Close
        </button>
      </div>
    </Popup>
  )
}
