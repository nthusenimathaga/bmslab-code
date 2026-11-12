import type { VersionSummary } from '@bms/shared/workspace'

/** "Today 10:41", or "2 Nov" for an earlier day. */
function when(at: string) {
  const then = new Date(at)
  return then.toDateString() === new Date().toDateString()
    ? `Today ${then.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}`
    : then.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })
}

/** The app's versions. Picking one shows it in the preview; an older one can be restored. */
export function VersionList({
  versions,
  picked,
  canEdit,
  busy,
  onLook,
  onRestore,
}: {
  versions: VersionSummary[]
  picked: number | null
  canEdit: boolean
  busy: boolean
  onLook: (version: VersionSummary) => void
  onRestore: (n: number) => void
}) {
  return (
    <ol className="vers">
      {versions.map((v) => (
        <li key={v.n} className={v.n === picked ? 'on' : undefined} data-testid="version-row" data-version={v.n}>
          <span className="n">v{v.n}</span>
          <span className="grow" style={{ minWidth: 0 }}>
            <span className="row wrap" style={{ gap: 6 }}>
              <button className="go" aria-pressed={v.n === picked} onClick={() => onLook(v)}>
                {v.label}
              </button>
              {v.current && <span className="tag">Current</span>}
              {v.live && <span className="tag live">Online</span>}
            </span>
            <small>
              {when(v.at)} · {v.madeBy === 'owner' ? 'you' : 'builder'}
            </small>
            {v.n === picked && !v.current && canEdit && (
              <button className="b bp" disabled={busy} onClick={() => onRestore(v.n)}>
                Restore this version
              </button>
            )}
          </span>
        </li>
      ))}
    </ol>
  )
}
