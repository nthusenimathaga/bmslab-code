import { helpTopics } from '@bms/shared/account'
import type { AdminHelpRequest } from '@bms/shared/admin'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { api } from '../lib/api'
import { ago, when } from '../lib/format'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/admin/help')({
  loader: () => api<AdminHelpRequest[]>('/admin/help'),
  component: Help,
})

const state = { open: ['Waiting for us', 'dot orange'], answered: ['Answered', 'dot green'], closed: ['Closed', 'dot'] } as const
const topic = (id: string) => helpTopics.find((t) => t.id === id)?.label ?? id

/** What owners wrote to the team, and the team's answers. */
function Help() {
  const requests = Route.useLoaderData()
  const [picked, setPicked] = useState<string | null>(null)
  const current = requests.find((r) => r.id === picked) ?? requests[0]
  const waiting = requests.filter((r) => r.status === 'open').length
  return (
    <>
      <h1>Help</h1>
      <p className="mut small" style={{ marginTop: 4 }}>
        {waiting} waiting for an answer
      </p>
      {!current ? (
        <p className="mut" style={{ marginTop: 32 }}>
          Nobody has written yet.
        </p>
      ) : (
        <div className="cols">
          <ul className="queue" aria-label="Requests" style={{ maxWidth: 340 }}>
            {requests.map((r) => (
              <li key={r.id}>
                <button aria-pressed={r.id === current.id} onClick={() => setPicked(r.id)} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <b>{r.workspace}</b>
                    <small>{ago(r.messages.at(-1)?.at ?? r.at)}</small>
                  </span>
                  <small>
                    <span className={state[r.status][1]} style={{ display: 'inline-block', marginRight: 8, verticalAlign: 'middle' }} />
                    {topic(r.topic)}
                    {r.app && ` · ${r.app}`}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <Thread key={current.id} request={current} />
        </div>
      )}
    </>
  )
}

function Thread({ request }: { request: AdminHelpRequest }) {
  const router = useRouter()
  const action = useAction()
  const [text, setText] = useState('')
  const [close, setClose] = useState(false)

  const reply = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await action.run(async () => {
      await api(`/admin/help/${request.id}/reply`, { body: { text, close } })
      await router.invalidate()
    })
    if (ok) setText('')
  }

  return (
    <section className="review" aria-label="Request">
      <header>
        <div>
          <h2>{request.workspace}</h2>
          <p className="mut small" style={{ marginTop: 2 }}>
            {topic(request.topic)}
            {request.app && ` · ${request.app}`} · {state[request.status][0]}
            {request.canOpenTest && ' · the owner lets the team open the app in Test'}
          </p>
        </div>
      </header>
      <div>
        <ul className="thread">
          {request.messages.map((m) => (
            <li key={m.at} className={m.from === 'team' ? 'team' : undefined}>
              <b>
                {m.name} · {when(m.at)}
              </b>
              {m.text}
            </li>
          ))}
        </ul>
        <form onSubmit={reply} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="lab">
            Your reply
            <textarea className="in" rows={3} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <Problem>{action.error}</Problem>
          <div className="row end wrap">
            <label className="row small" style={{ marginRight: 'auto', cursor: 'pointer' }}>
              <input type="checkbox" className="ck" checked={close} onChange={(e) => setClose(e.target.checked)} />
              Close the request
            </label>
            <button className="b bp" disabled={action.busy || !text.trim()}>
              Send reply
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}
