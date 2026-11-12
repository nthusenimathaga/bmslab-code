import type { Release } from '@bms/shared/publish'
import { Link, useRouter } from '@tanstack/react-router'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { when } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import { posterPdf } from '../../../lib/poster'
import { qrCode } from '../../../lib/qr'

type Props = { appId: string; name: string; release: Release; reload: () => Promise<unknown> }

const Badge = ({ tone, children }: { tone: 'navy' | 'green' | 'orange' | 'red'; children: ReactNode }) => <span className={`rel-badge ${tone}`}>{children}</span>

const Back = ({ appId, primary }: { appId: string; primary?: boolean }) => (
  <Link className={`b${primary ? ' bp' : ''}`} to="/apps/$appId" params={{ appId }}>
    Back to workspace
  </Link>
)

/** Submitted and waiting for someone at BMS Lab: where it is on the way to Live. */
export function InReview({ appId, release, reload }: Props) {
  const action = useAction()
  const gates = release.checks.find((c) => c.id === 'gates')
  const steps = [
    { title: 'Sent', detail: `${when(release.submittedAt)} · version ${release.version}`, state: 'done' },
    { title: gates?.state === 'pass' ? 'Safety checks passed' : 'Safety checks done', detail: gates?.text ?? 'Ready for team', state: 'done' },
    { title: 'Team check', detail: 'In progress', state: 'now' },
    { title: 'Online', detail: release.address, state: 'next' },
  ]
  return (
    <div className="rel-box">
      <Badge tone="navy">
        <svg className="ico" viewBox="0 0 24 24" style={{ width: 18, height: 18 }}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </Badge>
      <h1>Being Checked by Our Team</h1>
      <p className="lead">We check every app before it goes online the first time, and we’ll email you when it’s ready.</p>
      <ol className="trail" data-testid="review-trail">
        {steps.map((s) => (
          <li key={s.title} className={s.state}>
            <span className="mark">
              {s.state === 'done' && <Icon name="check" size={12} stroke={3} />}
              {s.state === 'now' && <span className="spin-ring" />}
            </span>
            <span>
              <b>{s.title}</b>
              <small>{s.detail}</small>
            </span>
          </li>
        ))}
      </ol>
      <Thread release={release} />
      <p className="rel-note">Keep building in Test while you wait. New changes don’t affect this check.</p>
      <Problem>{action.error}</Problem>
      <div className="rel-acts">
        <Back appId={appId} primary />
        {release.canEdit && (
          <button className="b bq mut" disabled={action.busy} onClick={() => action.run(async () => void (await api(`/apps/${appId}/release/cancel`, { method: 'POST' }), await reload()))}>
            Cancel check
          </button>
        )}
      </div>
    </div>
  )
}

/** What was said between the owner and the reviewer after the reviewer's note. */
function Thread({ release }: { release: Release }) {
  if (!release.thread.length) return null
  return (
    <ul className="rel-thread" data-testid="review-thread">
      {release.thread.map((m) => (
        <li key={m.at}>
          <b>{m.from === 'owner' ? m.name : `${m.name} · BMS Lab`}</b>
          <small>{when(m.at)}</small>
          <p>{m.text}</p>
        </li>
      ))}
    </ul>
  )
}

/** The reviewer asked for changes, or turned the app down: their words, and what the owner can do next. */
export function ReviewerSaid({ appId, release, reload }: Props) {
  const router = useRouter()
  const action = useAction()
  const [replying, setReplying] = useState(false)
  const [text, setText] = useState('')
  const rejected = release.status === 'rejected'

  // The reviewer's points go to the builder as the first message of a new chat.
  const fix = () =>
    action.run(async () => {
      const chat = await api<{ id: string }>(`/apps/${appId}/chats`, { method: 'POST' })
      const ask = [`The BMS Lab team asked for these fixes before this app can go online:`, release.note ?? '', ...release.items.map((i) => `- ${i}`)].filter(Boolean).join('\n')
      await api(`/apps/${appId}/chats/${chat.id}/messages`, { body: { text: ask, mode: 'build' } })
      await router.navigate({ to: '/apps/$appId', params: { appId }, search: { chat: chat.id } })
    })

  const reply = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await action.run(() => api(`/apps/${appId}/release/reply`, { body: { text } }))
    if (!ok) return
    setText('')
    setReplying(false)
    await reload()
  }

  return (
    <div className="rel-box wide">
      <Badge tone="orange">
        <Icon name="warning" size={18} />
      </Badge>
      <h1>{rejected ? 'Not Approved' : 'Fixes Needed'}</h1>
      <p className="lead">{rejected ? 'Your app is not online and this check is closed.' : 'Please fix these items, then publish again.'}</p>
      <section className="rel-said">
        <header>
          <span className="who">BL</span>
          <span>
            <b>{release.reviewer ?? 'BMS Lab team'}</b>
            <small>{release.decidedAt && when(release.decidedAt)}</small>
          </span>
        </header>
        <p>{release.note}</p>
        {release.items.length > 0 && (
          <ul>
            {release.items.map((item) => (
              <li key={item}>
                <span className="box" />
                {item}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Thread release={release} />
      {replying && (
        <form className="rel-reply" onSubmit={reply}>
          <label htmlFor="reply" className="sr">
            Your reply
          </label>
          <textarea id="reply" className="in" rows={3} required maxLength={2000} placeholder="Write to the reviewer…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row end">
            <button type="button" className="b" onClick={() => setReplying(false)}>
              Cancel
            </button>
            <button className="b bp" disabled={action.busy}>
              Send reply
            </button>
          </div>
        </form>
      )}
      <Problem>{action.error}</Problem>
      <div className="rel-acts">
        {!rejected && release.canEdit && (
          <button className="b bp" disabled={action.busy} onClick={fix}>
            Fix with the builder
          </button>
        )}
        {!rejected && release.canEdit && !replying && (
          <button className="b" onClick={() => setReplying(true)}>
            Reply to team
          </button>
        )}
        <Back appId={appId} primary={rejected} />
      </div>
      <p className="sub rel-foot">
        Sent {when(release.submittedAt)} · checked {release.decidedAt && when(release.decidedAt)} · version {release.version}
      </p>
    </div>
  )
}

/** Live: the address to hand out, and a poster with its QR code for the front desk. */
export function Published({ appId, name, release }: Props) {
  const [copied, setCopied] = useState(false)
  const code = useMemo(() => qrCode(release.url), [release.url])
  const copy = async () => {
    await navigator.clipboard.writeText(release.url).catch(() => undefined)
    setCopied(true)
  }
  const poster = () => {
    if (!code) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(posterPdf({ name, address: release.address, code }))
    link.download = `${release.address}-poster.pdf`
    link.click()
    // The browser needs the file for a moment after the click.
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
  return (
    <div className="rel-box">
      <Badge tone="green">
        <Icon name="check" size={18} stroke={2.4} />
      </Badge>
      <h1>{release.rollback ? `Online is back on version ${release.version}` : 'You’re Online!'}</h1>
      <p className="lead">{release.rollback ? 'Customers see the earlier version now.' : 'Customers can use your app now.'}</p>
      <div className="rel-addr">
        <a href={release.url} target="_blank" rel="noreferrer" data-testid="live-address">
          {release.address}
        </a>
        <button className="b b-sm" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="rel-acts" style={{ marginTop: 12 }}>
        <a className="b bp" href={release.url} target="_blank" rel="noreferrer">
          Open app
        </a>
        <a className="b" href={`https://wa.me/?text=${encodeURIComponent(release.url)}`} target="_blank" rel="noreferrer">
          Share on WhatsApp
        </a>
        <Back appId={appId} />
      </div>
      {code && (
        <div className="rel-qr">
          <svg viewBox={`0 0 ${code.length} ${code.length}`} role="img" aria-label={`QR code for ${release.address}`} shapeRendering="crispEdges">
            {code.flatMap((row, y) => row.map((dark, x) => dark && <rect key={`${x}.${y}`} x={x} y={y} width="1" height="1" />))}
          </svg>
          <div>
            <b>QR code for your desk</b>
            <button className="link" onClick={poster}>
              Download poster
            </button>
          </div>
        </div>
      )}
      <p className="sub rel-foot">
        Version {release.version} · {release.rollback ? 'restored' : release.reviewed ? 'approved' : 'published'} {release.liveAt && when(release.liveAt).replace(/^Today/, 'today')} · restore an earlier version anytime from
        History
      </p>
    </div>
  )
}

/** Going out now, stopped, or taken back: one plain message. */
export function Outcome({ appId, release }: Props) {
  const said =
    release.status === 'rolling'
      ? { tone: 'navy' as const, title: `Version ${release.version} is going online`, text: 'Takes a minute. Your online app stays running while it updates.' }
      : release.status === 'failed'
        ? { tone: 'red' as const, title: `Version ${release.version} did not go online`, text: release.error ?? 'Your Online app was not changed.' }
        : { tone: 'navy' as const, title: 'Cancelled', text: `Version ${release.version} taken back before check. Publish it again when you are ready.` }
  return (
    <div className="rel-box">
      <Badge tone={said.tone}>{release.status === 'rolling' ? <span className="spin-ring" /> : <Icon name={release.status === 'failed' ? 'warning' : 'close'} size={18} />}</Badge>
      <h1>{said.title}</h1>
      <p className="lead" role={release.status === 'failed' ? 'alert' : 'status'}>
        {said.text}
      </p>
      <div className="rel-acts">
        <Back appId={appId} primary />
      </div>
    </div>
  )
}
