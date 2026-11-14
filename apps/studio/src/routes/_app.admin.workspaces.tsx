import type { WorkspaceRow } from '@bms/shared/admin'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { AskText } from '../features/admin/parts'
import { api } from '../lib/api'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/admin/workspaces')({
  validateSearch: (search): { q?: string } => (typeof search.q === 'string' && search.q ? { q: search.q } : {}),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => api<WorkspaceRow[]>(`/admin/workspaces?q=${encodeURIComponent(deps.q ?? '')}`),
  component: Workspaces,
})

const plans = { trial: 'Free trial', paid: 'Paid', ended: 'Trial ended', unpaid: 'Payment failed' } as const
const state = { active: ['Active', 'dot green'], low: ['Build usage low', 'dot orange'], suspended: ['Frozen', 'dot red'] } as const

function Workspaces() {
  const rows = Route.useLoaderData()
  const { q } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [picked, setPicked] = useState<string | null>(null)
  const current = rows.find((r) => r.id === picked) ?? rows[0]
  const suspended = rows.filter((r) => r.status === 'suspended').length
  return (
    <>
      <div className="head">
        <div>
          <h1>Workspaces</h1>
          <p className="mut small" style={{ marginTop: 4 }}>
            {rows.length === 50 ? 'The newest 50 · search for the rest' : `${rows.length - suspended} active · ${suspended} suspended`}
          </p>
        </div>
        <label style={{ flex: '0 1 260px' }}>
          <span className="sr">Search workspaces</span>
          <input
            className="in"
            type="search"
            placeholder="Search business or owner"
            defaultValue={q ?? ''}
            onChange={(e) => void navigate({ search: e.target.value ? { q: e.target.value } : {}, replace: true })}
          />
        </label>
        <Link className="b bp" to="/admin/invites">
          New invite
        </Link>
      </div>

      {!current ? (
        <p className="mut" style={{ marginTop: 32 }}>
          No workspace matches.
        </p>
      ) : (
        <div className="cols">
          <div className="tw" style={{ flex: '999 1 480px', minWidth: 0 }}>
            <table className="t">
              <thead>
                <tr>
                  <th scope="col">Workspace</th>
                  <th scope="col">Apps</th>
                  <th scope="col">Build usage</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="choose" aria-selected={r.id === current.id} onClick={() => setPicked(r.id)}>
                    <td>
                      <button className="link" style={{ color: 'var(--ink)' }} onClick={() => setPicked(r.id)}>
                        {r.name}
                      </button>
                      <small>{r.owner}</small>
                    </td>
                    <td className="mut">{r.apps.length}</td>
                    <td className="num">{r.building}%</td>
                    <td className="mut" style={{ whiteSpace: 'nowrap' }}>
                      <span className={state[r.status][1]} />
                      {state[r.status][0]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Details key={current.id} workspace={current} />
        </div>
      )}
    </>
  )
}

function Details({ workspace: w }: { workspace: WorkspaceRow }) {
  const router = useRouter()
  const action = useAction()
  const [amount, setAmount] = useState('50')
  const [reason, setReason] = useState('')
  const [days, setDays] = useState('7')
  const [asking, setAsking] = useState<'message' | 'suspend' | null>(null)
  const at = `/admin/workspaces/${w.id}`

  const act = (work: () => Promise<unknown>) =>
    action.run(async () => {
      await work()
      await router.invalidate()
    })
  const give = (e: FormEvent) => {
    e.preventDefault()
    const rand = Number(amount.replace(/[\sR,]/gi, ''))
    if (!Number.isInteger(rand) || rand < 1 || rand > 2000) return action.setError('Enter whole rand from 1 to 2\u00a0000, such as 50.')
    void act(async () => {
      await api(`${at}/building`, { body: { rand, reason } })
      setReason('')
    })
  }
  const extend = (e: FormEvent) => {
    e.preventDefault()
    const n = Number(days)
    if (!Number.isInteger(n) || n < 1 || n > 60) return action.setError('Enter whole days from 1 to 60.')
    void act(() => api(`${at}/trial`, { body: { days: n } }))
  }

  return (
    <aside className="about" aria-label="Workspace">
      <div>
        <h2 className="h2">{w.name}</h2>
        <p className="sub" style={{ marginTop: 2 }}>
          {w.owner} · {w.ownerEmail} · joined {new Date(w.joined).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}
        </p>
      </div>
      {w.suspended && (
        <p className="note note-bad" data-testid="suspended">
          Frozen: {w.suspended.reason} {w.suspended.byFlag ? 'An open Safety flag holds it; dismissing the flag lifts this.' : ''}
        </p>
      )}
      <dl>
        <div>
          <dt className="mut">Apps</dt>
          <dd>{w.apps.length ? w.apps.map((a) => `${a.name}${a.offline ? ' (offline)' : a.live ? ' (online)' : ''}`).join(', ') : 'None'}</dd>
        </div>
        <div>
          <dt className="mut">Plan</dt>
          <dd data-testid="plan-state">
            {plans[w.plan]}
            {w.plan === 'trial' && w.trialEndsAt && ` to ${new Date(w.trialEndsAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}`}
          </dd>
        </div>
        <div>
          <dt className="mut">Build usage this month</dt>
          <dd className="num" data-testid="building">
            {w.building}%
          </dd>
        </div>
        <div>
          <dt className="mut">Team</dt>
          <dd>
            {w.team} {w.team === 1 ? 'person' : 'people'}
          </dd>
        </div>
        <div>
          <dt className="mut">Invited by</dt>
          <dd>{w.invitedBy}</dd>
        </div>
      </dl>

      <form onSubmit={give} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p className="small" style={{ fontWeight: 500 }}>
          Give extra building this month (rand of AI cost)
        </p>
        <div className="inline">
          <label style={{ flex: '0 0 90px' }}>
            <span className="sr">Rand of build usage to give</span>
            <input className="in" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>
            <span className="sr">Reason</span>
            <input className="in" placeholder="Reason (logged)" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button className="b bp" disabled={action.busy || reason.trim().length < 3}>
            Apply
          </button>
        </div>
      </form>
      {(w.plan === 'trial' || w.plan === 'ended') && (
        <form onSubmit={extend} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p className="small" style={{ fontWeight: 500 }}>
            Extend free trial
          </p>
          <div className="inline">
            <label style={{ flex: '0 0 90px' }}>
              <span className="sr">Days to add</span>
              <input className="in" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
            <button className="b" disabled={action.busy}>
              Add days
            </button>
          </div>
        </form>
      )}
      <Problem>{action.error}</Problem>

      <div className="row wrap">
        <button className="b" onClick={() => setAsking('message')}>
          Message Owner
        </button>
        {w.suspended && !w.suspended.byFlag ? (
          <button className="b" disabled={action.busy} onClick={() => act(() => api(`${at}/resume`, { method: 'POST' }))}>
            Unfreeze
          </button>
        ) : w.suspended ? (
          <Link className="b" to="/admin/safety">
            Open Safety
          </Link>
        ) : (
          <button className="b bd" onClick={() => setAsking('suspend')}>
            Freeze workspace
          </button>
        )}
      </div>
      {w.apps
        .filter((a) => a.offline)
        .map((a) => (
          <button key={a.id} className="b" disabled={action.busy} onClick={() => act(() => api(`/admin/apps/${a.id}/online`, { method: 'POST' }))}>
            Put {a.name} back online
          </button>
        ))}

      {asking === 'message' && (
        <AskText
          title={`Write to ${w.name}`}
          label="Your message"
          note="It is emailed to the workspace’s owners and shows on their Help page, where they can reply."
          button="Send"
          onClose={() => setAsking(null)}
          onSubmit={(text) => api(`${at}/message`, { body: { text } })}
        />
      )}
      {asking === 'suspend' && (
        <AskText
          title={`Freeze ${w.name}?`}
          label="Reason"
          note="Nothing can be built or published in this workspace until the suspension is lifted. Its published apps stay up; take one offline from Safety. The owner is shown the reason."
          button="Freeze workspace"
          danger
          onClose={() => setAsking(null)}
          onSubmit={async (text) => {
            await api(`${at}/suspend`, { body: { reason: text } })
            await router.invalidate()
          }}
        />
      )}
    </aside>
  )
}
