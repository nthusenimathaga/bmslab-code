import { flagSources, type Flag } from '@bms/shared/admin'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Problem } from '../components/Problem'
import { AskText } from '../features/admin/parts'
import { api } from '../lib/api'
import { ago } from '../lib/format'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/admin/safety')({
  loader: () => api<Flag[]>('/admin/flags'),
  component: Safety,
})

const severity = { high: ['High', 'dot red'], medium: ['Medium', 'dot orange'], low: ['Low', 'dot'] } as const
const closed = { dismissed: 'dismissed', upheld: 'app taken offline' } as const

/** Flags from the automatic checks and from the public, and what to do about each. */
function Safety() {
  const flags = Route.useLoaderData()
  const [picked, setPicked] = useState<string | null>(null)
  const current = flags.find((f) => f.id === picked) ?? flags[0]
  return (
    <>
      <h1>Safety Alerts</h1>
      <p className="mut small" style={{ marginTop: 4, maxWidth: 640 }}>
        Flags from automatic checks and reports. Act within the HostAfrica acceptable use policy and South African law.
      </p>
      {!current ? (
        <p className="mut" style={{ marginTop: 32 }}>
          No flags.
        </p>
      ) : (
        <div className="cols">
          <ul className="queue" aria-label="Warnings" style={{ maxWidth: 340 }}>
            {flags.map((f) => (
              <li key={f.id}>
                <button aria-pressed={f.id === current.id} onClick={() => setPicked(f.id)} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <b>{f.app}</b>
                    <small>{ago(f.at)}</small>
                  </span>
                  <small>
                    <span className={f.status === 'open' ? severity[f.severity][1] : 'dot'} style={{ display: 'inline-block', marginRight: 8, verticalAlign: 'middle' }} />
                    {f.reason.length > 60 ? `${f.reason.slice(0, 57)}…` : f.reason}
                    {f.status !== 'open' && ` · ${closed[f.status]}`}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <Details key={current.id} flag={current} />
        </div>
      )}
    </>
  )
}

function Details({ flag }: { flag: Flag }) {
  const router = useRouter()
  const action = useAction()
  const [asking, setAsking] = useState<'proof' | 'offline' | null>(null)
  const at = `/admin/flags/${flag.id}`
  const open = flag.status === 'open'
  const act = (work: () => Promise<unknown>) =>
    action.run(async () => {
      await work()
      await router.invalidate()
    })
  const done = async (work: Promise<unknown>) => {
    await work
    await router.invalidate()
  }

  return (
    <section className="review" aria-label="Flag">
      <header>
        <div>
          <h2>{flag.app}</h2>
          <p className="mut small" style={{ marginTop: 2 }}>
            {flag.workspace} · {flagSources[flag.source]} · {severity[flag.severity][0]}
          </p>
        </div>
        {!open && <span className="sub">{flag.status === 'dismissed' ? 'Dismissed' : 'App taken offline'}</span>}
      </header>
      <div>
        <p style={{ lineHeight: 1.6 }}>{flag.reason}</p>
        <h3 style={{ marginTop: 20 }}>Proof</h3>
        <ul>
          {flag.evidence.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <h3 style={{ marginTop: 20 }}>Done so far</h3>
        <p className="small">
          {flag.done || 'Nothing.'}
          {flag.askedAt && ` The client was asked for proof ${ago(flag.askedAt).toLowerCase()}.`}
        </p>
        <Problem>{action.error}</Problem>
      </div>
      <footer hidden={!open && !flag.offline}>
        {flag.offline && flag.appId && (
          <button className="b" disabled={action.busy} onClick={() => act(() => api(`/admin/apps/${flag.appId}/online`, { method: 'POST' }))}>
            Put back online
          </button>
        )}
        {open && (
          <>
            <button className="b bq" disabled={action.busy} onClick={() => act(() => api(`${at}/dismiss`, { method: 'POST' }))}>
              Dismiss
            </button>
            <button className="b" disabled={flag.workspace === 'No workspace'} onClick={() => setAsking('proof')}>
              Ask Owner for licence/proof
            </button>
            <button className="b bdf" disabled={!flag.appId || flag.offline} onClick={() => setAsking('offline')}>
              Take offline
            </button>
          </>
        )}
      </footer>

      {asking === 'proof' && (
        <AskText
          title="Ask the Owner for licence/proof"
          label="Your message"
          note="It is emailed to the workspace’s owners and shows on their Help page, where they reply."
          start={`Our checks flagged ${flag.app}: ${flag.reason}\n\nPlease reply with proof that you may do this, such as your licence or registration number, so that we can let the app carry on.`}
          button="Send"
          onClose={() => setAsking(null)}
          onSubmit={(text) => done(api(`${at}/proof`, { body: { text } }))}
        />
      )}
      {asking === 'offline' && (
        <AskText
          title={`Take ${flag.app} offline?`}
          label="Reason"
          note="Visitors get a neutral “unavailable” page at every address the app has, and it sends nothing. The owners are told the reason by email and SMS."
          button="Take offline"
          danger
          onClose={() => setAsking(null)}
          onSubmit={(text) => done(api(`${at}/offline`, { body: { reason: text } }))}
        />
      )}
    </section>
  )
}
