import { helpTopics, type Help as HelpData, type HelpRequest, type HelpTopic } from '@bms/shared/account'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
import { Popup } from '../features/workspace/components/Popup'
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
  open: { label: 'Waiting for team', dot: 'dot orange' },
  answered: { label: 'Answered', dot: 'dot green' },
  closed: { label: 'Closed', dot: 'dot' },
}

function Help() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const search = Route.useSearch()
  const help = Route.useLoaderData()
  // Arriving from a link that says what it is about opens the form straight away.
  const [writing, setWriting] = useState(Boolean(search.topic || search.app))
  const [open, setOpen] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const newRequest = (
    <button className="b bp" onClick={() => setWriting(true)}>
      <Icon name="plus" size={15} stroke={2} />
      New help request
    </button>
  )

  return (
    <div className="page">
      <TopBar me={me} current="help" />
      <div className="scroll">
        <main className="main w-1040">
          <div className="row between wrap">
            <div>
              <h1>Talk to a person</h1>
              <p className="mut" style={{ marginTop: 4 }}>
                A member of the BMS Lab team replies here and by email.
              </p>
            </div>
            {help.requests.length > 0 && newRequest}
          </div>
          {sent && (
            <p className="note note-ok" role="status" style={{ marginTop: 16 }}>
              Sent. We’ll reply here and by email.
            </p>
          )}

          {help.requests.length ? (
            <ul className="requests" data-testid="requests">
              {help.requests.map((r) => (
                <li key={r.id}>
                  <button className="request" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                      <b>{r.messages[0]?.text.split('\n')[0]?.slice(0, 80) ?? helpTopics.find((t) => t.id === r.topic)?.label}</b>
                      <span className="sub nowrap">{ago(r.at)}</span>
                    </span>
                    <small>
                      <span className={state[r.status].dot} />
                      {state[r.status].label}
                      {` · ${helpTopics.find((t) => t.id === r.topic)?.label ?? 'Other'}`}
                      {r.app && ` · ${r.app}`}
                    </small>
                  </button>
                  {open === r.id && <Thread request={r} onChange={() => router.invalidate()} />}
                </li>
              ))}
            </ul>
          ) : (
            <div className="none">
              <span className="glyph" aria-hidden="true">
                <Icon name="chats" size={20} />
              </span>
              <h2>No requests yet</h2>
              <p className="mut">Ask us anything about building, billing or your apps. What you send shows here, with our replies.</p>
              {newRequest}
            </div>
          )}
        </main>
      </div>

      {writing && (
        <NewRequest
          apps={help.apps}
          topic={search.topic}
          app={search.app}
          onClose={() => setWriting(false)}
          onSent={async (id) => {
            await router.invalidate()
            setWriting(false)
            setOpen(id)
            setSent(true)
          }}
        />
      )}
    </div>
  )
}

/** The form for a new request, in a popup over the list. */
function NewRequest(props: { apps: HelpData['apps']; topic?: HelpTopic; app?: string; onClose: () => void; onSent: (id: string) => Promise<void> }) {
  const [topic, setTopic] = useState<HelpTopic>(props.topic ?? 'build')
  const [appId, setAppId] = useState(props.app && props.apps.some((a) => a.id === props.app) ? props.app : (props.apps[0]?.id ?? ''))
  const [message, setMessage] = useState('')
  const [access, setAccess] = useState(true)
  const action = useAction()

  const send = async (e: FormEvent) => {
    e.preventDefault()
    let id = ''
    const ok = await action.run(async () => {
      id = (await api<HelpRequest>('/help', { body: { topic, appId: appId || undefined, message, access: access && Boolean(appId) } })).id
    })
    if (ok) await props.onSent(id)
  }

  return (
    <Popup title="New help request" onClose={props.onClose}>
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
              {props.apps.map((a) => (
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
          <textarea className="in area" rows={6} required autoFocus maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        {appId && (
          <label className="check">
            <input type="checkbox" checked={access} onChange={(e) => setAccess(e.target.checked)} />
            Let BMS Lab staff open my Test app to help (for 7 days; we never open your Online data)
          </label>
        )}
        <Problem>{action.error}</Problem>
        <div className="row end">
          <button type="button" className="b" onClick={props.onClose}>
            Cancel
          </button>
          <button className="b bp" disabled={action.busy || !message.trim()}>
            Send
          </button>
        </div>
      </form>
    </Popup>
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
    <div className="convo">
      {request.messages.map((m, i) => (
        <p key={i} className={m.from === 'team' ? undefined : 'mine'}>
          <b>{m.from === 'team' ? m.name : 'You'}</b>
          {m.text}
        </p>
      ))}
      {request.status !== 'closed' && (
        <form className="row" onSubmit={reply}>
          <label className="sr" htmlFor={`reply-${request.id}`}>
            Reply
          </label>
          <input id={`reply-${request.id}`} placeholder="Write a reply…" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="b bp" disabled={action.busy || !text.trim()}>
            Send
          </button>
        </form>
      )}
      <Problem>{action.error}</Problem>
    </div>
  )
}
