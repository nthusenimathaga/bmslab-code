import type { ChatActions, Of } from '../chat'

export function VersionCard({ m, on }: { m: Of<'version'>; on: ChatActions }) {
  return (
    <div className="vcard" data-kind="version" data-role="assistant">
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="var(--success)" />
        <path d="m7.5 12 3 3 6-6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>
        <b>{m.label}</b>
        <small>
          Version {m.version}
          {m.checks > 0 && ` · ${m.checks} ${m.checks === 1 ? 'check' : 'checks'} passed`}
        </small>
      </span>
      {on.canEdit && (
        <button className="b b-xs" disabled={on.busy} onClick={() => (m.latest ? on.undo() : on.restore(m.version))}>
          {m.latest ? 'Undo' : 'Restore'}
        </button>
      )}
    </div>
  )
}
