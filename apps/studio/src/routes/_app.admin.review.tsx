import { reviewChecklist, type Review } from '@bms/shared/publish'
import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Problem } from '../components/Problem'
import { CheckMark } from '../features/publish/components/CheckMark'
import { api } from '../lib/api'
import { ago, when } from '../lib/format'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/admin/review')({
  beforeLoad: ({ context }) => {
    if (!context.me.operator) throw redirect({ to: '/' })
  },
  loader: () => api<Review[]>('/admin/reviews'),
  component: ReviewQueue,
})

/** The review queue: what owners submitted, what each app uses, and the decision. */
function ReviewQueue() {
  const reviews = Route.useLoaderData()
  const [picked, setPicked] = useState<string | null>(null)
  const current = reviews.find((r) => r.id === picked) ?? reviews[0]
  const waiting = reviews.filter((r) => r.status === 'review').length
  return (
    <div className="adm">
      <nav aria-label="Admin">
        <div className="brand">
          <b>BMS Lab</b>Admin
        </div>
        <div>
          <a href="/admin/review" aria-current="page">
            Review<small>{waiting || ''}</small>
          </a>
          <Link to="/">Back to the studio</Link>
        </div>
      </nav>
      <main>
        <h1>Review</h1>
        <p className="mut small" style={{ marginTop: 4 }}>
          {waiting} waiting · first publishes and flagged changes
        </p>
        {!current ? (
          <p className="mut" style={{ marginTop: 32 }}>
            Nothing is waiting for review.
          </p>
        ) : (
          <div className="cols">
            <ul className="queue" aria-label="Queue">
              {reviews.map((r) => (
                <li key={r.id}>
                  <button aria-pressed={r.id === current.id} onClick={() => setPicked(r.id)}>
                    <span>
                      <b>{r.app}</b>
                      <small>{r.workspace}</small>
                    </span>
                    <small>{r.status === 'changes' ? 'Changes asked' : ago(r.submittedAt)}</small>
                  </button>
                </li>
              ))}
            </ul>
            <Details key={current.id} review={current} />
          </div>
        )}
      </main>
    </div>
  )
}

function Details({ review }: { review: Review }) {
  const router = useRouter()
  const action = useAction()
  const [ticks, setTicks] = useState<string[]>([])
  const [mode, setMode] = useState<'changes' | 'reject' | 'reply' | null>(null)
  const [note, setNote] = useState('')
  const [items, setItems] = useState('')
  const at = `/admin/reviews/${review.id}`
  const open = review.status === 'review'

  const decide = (decision: 'approve' | 'changes' | 'reject') =>
    action.run(async () => {
      const list = items.split('\n').map((i) => i.trim()).filter(Boolean)
      await api(`${at}/decision`, { body: { decision, note, items: decision === 'changes' ? list : [] } })
      await router.invalidate()
    })
  const reply = () =>
    action.run(async () => {
      await api(`${at}/reply`, { body: { text: note } })
      setNote('')
      setMode(null)
      await router.invalidate()
    })
  // The window is opened by the click itself, so the browser lets it through, and pointed at the preview once the address is known.
  const preview = () => {
    const tab = window.open('about:blank', '_blank')
    void action.run(async () => {
      const { url } = await api<{ url: string }>(`${at}/preview`, { method: 'POST' })
      if (tab) tab.location.href = url
    })
  }

  return (
    <section className="review" aria-label="Details">
      <header>
        <div>
          <h2>{review.app}</h2>
          <p className="mut small" style={{ marginTop: 2 }}>
            {review.address} · version {review.version} · {review.reasons.join(' · ') || 'Review'}
          </p>
        </div>
        <button className="b b-sm" onClick={preview}>
          Open preview
        </button>
      </header>
      <div>
        <p className="mut" style={{ lineHeight: 1.6 }}>
          {review.summary}
        </p>
        <div className="two">
          <div>
            <h3>Uses</h3>
            <ul>{review.uses.length ? review.uses.map((u) => <li key={u}>{u}</li>) : <li className="mut">Nothing outside its own pages</li>}</ul>
          </div>
          <div>
            <h3>Automatic checks</h3>
            <ul>
              {review.checks.map((c) => (
                <li key={c.id}>
                  <CheckMark state={c.state} size={14} />
                  {c.text}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {(review.note || review.thread.length > 0) && (
          <>
            <h3 style={{ marginTop: 24 }}>What was said</h3>
            <ul data-testid="review-thread">
              {review.note && (
                <li>
                  <span>
                    <b>You asked:</b> {review.note} {review.items.length > 0 && `(${review.items.join('; ')})`}
                  </span>
                </li>
              )}
              {review.thread.map((m) => (
                <li key={m.at}>
                  <span>
                    <b>{m.from === 'owner' ? m.name : 'BMS Lab'}</b> · {when(m.at)}: {m.text}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        {open && (
          <>
            <h3 style={{ marginTop: 24 }}>Reviewer checklist</h3>
            <div className="ticks">
              {reviewChecklist.map((t) => (
                <label key={t}>
                  <input type="checkbox" className="ck" checked={ticks.includes(t)} onChange={() => setTicks(ticks.includes(t) ? ticks.filter((x) => x !== t) : [...ticks, t])} />
                  {t}
                </label>
              ))}
            </div>
          </>
        )}

        {mode && (
          <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="lab">
              {mode === 'reply' ? 'Your reply' : mode === 'changes' ? 'What the owner needs to change' : 'Why this app cannot go live'}
              <textarea className="in" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            {mode === 'changes' && (
              <label className="lab">
                Items, one on each line
                <textarea className="in" rows={3} value={items} onChange={(e) => setItems(e.target.value)} />
              </label>
            )}
          </div>
        )}
        <Problem>{action.error}</Problem>
      </div>
      <footer>
        {mode ? (
          <>
            <button className="b" onClick={() => setMode(null)}>
              Back
            </button>
            <button className="b bp" disabled={action.busy || !note.trim()} onClick={() => (mode === 'reply' ? reply() : decide(mode))}>
              {mode === 'reply' ? 'Send reply' : mode === 'changes' ? 'Send to the owner' : 'Reject'}
            </button>
          </>
        ) : (
          <>
            <button className="b bq" onClick={() => setMode('reply')}>
              Reply
            </button>
            {open && (
              <>
                <button className="b bq danger" onClick={() => setMode('reject')}>
                  Reject
                </button>
                <button className="b" onClick={() => setMode('changes')}>
                  Request changes
                </button>
                <button className="b bp" disabled={action.busy || ticks.length < reviewChecklist.length} title={ticks.length < reviewChecklist.length ? 'Tick the checklist first' : undefined} onClick={() => decide('approve')}>
                  Approve
                </button>
              </>
            )}
          </>
        )}
      </footer>
    </section>
  )
}
