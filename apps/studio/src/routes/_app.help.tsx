import { helpTopics, type Help as HelpData, type HelpRequest, type HelpTopic } from '@bms/shared/account'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
import { api } from '../lib/api'
import { ago } from '../lib/format'
import { useAction } from '../lib/hooks'

type Search = { topic?: HelpTopic; app?: string }

export const Route = createFileRoute('/_app/help')({
  validateSearch: (search): Search => ({
    ...(helpTopics.some((t) => t.id === search.topic) && { topic: search.topic as HelpTopic }),
    ...(typeof search.app === 'string' && { app: search.app }),
  }),
  loader: () => api<HelpData>('/help'),
  component: Help,
})

const state: Record<HelpRequest['status'], { label: string; dot: string }> = {
  open: { label: 'Waiting for the team', dot: 'dot orange' },
  answered: { label: 'Answered', dot: 'dot green' },
  closed: { label: 'Closed', dot: 'dot' },
}

function Help() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const search = Route.useSearch()
  const help = Route.useLoaderData()
  const [topic, setTopic] = useState<HelpTopic>(search.topic ?? 'build')
  const [appId, setAppId] = useState(search.app && help.apps.some((a) => a.id === search.app) ? search.app : (help.apps[0]?.id ?? ''))
  const [message, setMessage] = useState('')
  const [access, setAccess] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const action = useAction()

  const send = async (e: FormEvent) => {
    e.preventDefault()
    setSent(false)
    const ok = await action.run(async () => {
      const made = await api<HelpRequest>('/help', { body: { topic, appId: appId || undefined, message, access: access && Boolean(appId) } })
      await router.invalidate()
      setOpen(made.id)
    })
    if (ok) {
      setMessage('')
      setSent(true)
    }
  }

  return (
    <div className="page">
      <TopBar me={me} current="help" />
      <main className="main w-1040 help">
        <section>
          <h1>Talk to a person</h1>
          <p className="mut" style={{ marginTop: 4 }}>
            A member of the BMS Lab team replies here and by email.
          </p>
          <form onSubmit={send}>
            <div className="fields" style={{ marginTop: 0 }}>
              <label className="lab">
                What’s it about?
                <select className="in" value={topic} onChange={(e) => setTopic(e.target.value as HelpTopic)}>
                  {helpTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="lab">
                Which app?
                <select className="in" value={appId} onChange={(e) => setAppId(e.target.value)}>
                  {help.apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                  <option value="">None</option>
                </select>
              </label>
            </div>
            <label className="lab">
              Message
              <textarea className="in area" rows={6} required maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>
            {appId && (
              <label className="check">
                <input type="checkbox" checked={access} onChange={(e) => setAccess(e.target.checked)} />
                Let the team open my app in Test to look
              </label>
            )}
            <Problem>{action.error}</Problem>
            {sent && (
              <p className="note note-ok" role="status">
                Sent. We’ll reply here and by email.
              </p>
            )}
            <div className="row end">
              <button className="b bp" disabled={action.busy || !message.trim()}>
                Send
              </button>
            </div>
          </form>
        </section>

        <aside>
          <h2 className="h2">Your requests</h2>
          {help.requests.length ? (
            <ul className="requests" data-testid="requests">
              {help.requests.map((r) => (
                <li key={r.id}>
                  <button className="request" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                      <b>{r.messages[0]?.text.split('\n')[0]?.slice(0, 60) ?? helpTopics.find((t) => t.id === r.topic)?.label}</b>
                      <span className="sub nowrap">{ago(r.at)}</span>
                    </span>
                    <small>
                      <span className={state[r.status].dot} />
                      {state[r.status].label}
                      {r.app && ` · ${r.app}`}
                    </small>
                  </button>
                  {open === r.id && <Thread request={r} onChange={() => router.invalidate()} />}
                </li>
              ))}
            </ul>
          ) : (
            <p className="sub" style={{ marginTop: 10 }}>
              Nothing yet. What you send shows here, with our replies.
            </p>
          )}
        </aside>
      </main>
    </div>
  )
}

/** One request: what was said, oldest first, and a box to add to it. */
function Thread({ request, onChange }: { request: HelpRequest; onChange: () => Promise<unknown> }) {
  const [text, setText] = useState('')
  const action = useAction()
  const reply = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await action.run(async () => {
      await api(`/help/${request.id}/reply`, { body: { message: text } })
      await onChange()
    })
    if (ok) setText('')
  }
  return (
    <div className="thread">
      {request.messages.map((m, i) => (
        <p key={i} className={m.from === 'team' ? 'from-team' : undefined}>
          <b>{m.from === 'team' ? m.name : 'You'}</b>
          {m.text}
        </p>
      ))}
      {request.status !== 'closed' && (
        <form className="row" onSubmit={reply}>
          <label className="sr" htmlFor={`reply-${request.id}`}>
            Reply
          </label>
          <input id={`reply-${request.id}`} className="in in-sm" placeholder="Reply" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="b" disabled={action.busy || !text.trim()}>
            Send
          </button>
        </form>
      )}
      <Problem>{action.error}</Problem>
    </div>
  )
}
