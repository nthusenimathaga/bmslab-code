import type { Share } from '@bms/shared/dashboard'
import { Link } from '@tanstack/react-router'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { initials } from '../../../lib/format'
import { useAction, useDismiss } from '../../../lib/hooks'

const access = { owner: 'Owner', editor: 'Can edit', viewer: 'Can view' } as const

/** Share: the test link anyone can try the Test version with, and who works on the app. */
export function ShareMenu({ appId, name }: { appId: string; name: string }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(
    open,
    useCallback(() => setOpen(false), []),
  )
  return (
    <div className="share" ref={ref}>
      <button className="b b-sm" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="share" size={15} />
        Share
      </button>
      {open && <SharePopup appId={appId} name={name} onClose={() => setOpen(false)} />}
    </div>
  )
}

function SharePopup({ appId, name, onClose }: { appId: string; name: string; onClose: () => void }) {
  const [share, setShare] = useState<Share | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'editor' | 'viewer'>('editor')
  const [note, setNote] = useState<string | null>(null)
  const action = useAction()
  const { run } = action

  const load = useCallback(async () => setShare(await api<Share>(`/apps/${appId}/share`)), [appId])
  useEffect(() => {
    void load().catch(() => undefined)
  }, [load])

  const toggle = () =>
    run(async () => {
      const { testLink } = await api<{ testLink: string | null }>(`/apps/${appId}/test-link`, { method: 'PUT', body: { on: !share?.testLink } })
      setShare((now) => now && { ...now, testLink })
    })

  const copy = async () => {
    if (!share?.testLink) return
    await navigator.clipboard.writeText(share.testLink).catch(() => undefined)
    setNote('Link copied.')
  }

  const invite = async (e: FormEvent) => {
    e.preventDefault()
    const to = email.trim()
    if (!(await run(() => api('/team/invites', { body: { email: to, role } })))) return
    setEmail('')
    setNote(`Invite sent to ${to}.`)
  }

  return (
    <section className="share-pop" role="dialog" aria-labelledby="share-title">
      <div className="row between">
        <h2 id="share-title">Share {name}</h2>
        <button className="icon-b" aria-label="Close" onClick={onClose} style={{ width: 24, height: 24 }}>
          <Icon name="close" />
        </button>
      </div>

      <div className="box">
        <div className="row" style={{ gap: 12 }}>
          <span className="grow">
            <b>Test link</b>
            <span className="sub">Anyone with the link can try the test version</span>
          </span>
          <button className="switch" role="switch" aria-checked={Boolean(share?.testLink)} aria-label="Turn test link on or off" disabled={!share || action.busy} onClick={toggle}>
            <span />
          </button>
        </div>
        {share?.testLink && (
          <div className="row" style={{ marginTop: 10, gap: 6 }}>
            <label htmlFor="test-link" className="sr">
              Test link
            </label>
            <input id="test-link" className="in mut grow" readOnly value={share.testLink} onFocus={(e) => e.target.select()} />
            <button className="b" onClick={copy}>
              Copy
            </button>
          </div>
        )}
      </div>

      {share?.canManage && (
        <>
          <p className="label">Invite someone to work on this app</p>
          <form className="row" style={{ gap: 6 }} onSubmit={invite}>
            <label htmlFor="share-email" className="sr">
              Email
            </label>
            <input id="share-email" className="in grow" type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <label htmlFor="share-access" className="sr">
              Access
            </label>
            <select id="share-access" className="in" style={{ width: 100 }} value={role} onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}>
              <option value="editor">Can edit</option>
              <option value="viewer">Can view</option>
            </select>
            <button className="b bp" disabled={action.busy}>
              Invite
            </button>
          </form>
        </>
      )}
      <Problem>{action.error}</Problem>
      {note && (
        <p className="sub" role="status" style={{ marginTop: 8 }}>
          {note}
        </p>
      )}

      <ul>
        {share?.people.map((p) => (
          <li key={p.email}>
            <span className="who">{initials(p)}</span>
            <span>
              {p.name ?? p.email}
              {p.you && ' (you)'}
            </span>
            <span className="sub">{access[p.role]}</span>
          </li>
        ))}
      </ul>
      <Link to="/team" className="sub" style={{ display: 'inline-block', marginTop: 6, textDecoration: 'none', color: 'var(--navy)' }}>
        Manage your whole team
      </Link>
    </section>
  )
}
