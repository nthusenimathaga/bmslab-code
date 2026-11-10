import {
  briefSections,
  missing,
  paymentLabels,
  paymentProviders,
  type Brief,
  type BriefSection,
} from '@bms/shared/brief'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { api, type AppDetail } from '../lib/api'
import { BackIcon, FlowBar, Icon, Problem, useAction } from '../lib/ui'

export const Route = createFileRoute('/_app/apps/$appId/brief/')({
  loader: ({ params }) => api<AppDetail>(`/apps/${params.appId}`),
  component: BriefSummary,
})

type SectionKey = BriefSection['key']

function BriefSummary() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const app = Route.useLoaderData()
  const [brief, setBrief] = useState(app.brief.data)
  const [editing, setEditing] = useState<SectionKey | null>(null)
  const action = useAction()
  const canEdit = app.canEdit && !app.brief.locked
  const todo = missing(brief)

  const save = async (next: Brief) => {
    const ok = await action.run(async () => {
      const saved = await api<{ data: Brief }>(`/apps/${appId}/brief`, { method: 'PUT', body: { data: next } })
      setBrief(saved.data)
    })
    if (ok) setEditing(null)
  }

  const createPlan = async () => {
    const ok = await action.run(() => api(`/apps/${appId}/plan`, { method: 'POST' }))
    if (ok) await router.navigate({ to: '/apps/$appId/plan', params: { appId } })
  }

  return (
    <div className="page">
      <FlowBar
        title={brief.appName ?? app.name}
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <main className="brief">
        <p className="small" style={{ color: 'var(--subtle)' }}>
          Brief
        </p>
        <h1>{brief.appName ?? app.name}</h1>
        {(brief.summary ?? brief.goal) && <p className="lead">{brief.summary ?? brief.goal}</p>}

        {briefSections(brief).map((section) => (
          <section key={section.key} aria-label={section.heading}>
            <div className="row between" style={{ alignItems: 'baseline', marginBottom: 4 }}>
              <h2>{section.heading}</h2>
              {canEdit && editing !== section.key && (
                <button className="link small" style={{ fontWeight: 400 }} onClick={() => setEditing(section.key)}>
                  Edit
                </button>
              )}
            </div>
            {editing === section.key ? (
              <SectionForm section={section.key} brief={brief} busy={action.busy} onSave={save} onCancel={() => setEditing(null)} />
            ) : (
              <dl>
                {section.rows.map((row, i) => (
                  <div key={i}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        ))}

        <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {canEdit && todo.length > 0 && (
            <p className="note note-ok">Still needed before a plan can be made: {todo.map((item) => item.label).join(', ')}.</p>
          )}
          <Problem>{action.error}</Problem>
        </div>
        <div className="row end" style={{ marginTop: 16 }}>
          {app.brief.locked ? (
            <Link className="b bp" style={{ padding: '0 16px' }} to="/apps/$appId/plan" params={{ appId }}>
              See the plan
            </Link>
          ) : (
            canEdit && (
              <>
                <Link className="b" to="/apps/$appId/brief/chat" params={{ appId }}>
                  Edit in chat
                </Link>
                <button className="b bp" style={{ padding: '0 16px' }} disabled={action.busy || todo.length > 0} onClick={createPlan}>
                  Create plan
                </button>
              </>
            )
          )}
        </div>
      </main>
    </div>
  )
}

type Pair = { label: string; value: string }

/** A list of pairs to edit, such as a kind of user and what they do. */
function Pairs(props: { rows: Pair[]; onChange: (rows: Pair[]) => void; what: string; label: string; value: string; labelMax: number }) {
  const set = (i: number, change: Partial<Pair>) => props.onChange(props.rows.map((row, j) => (j === i ? { ...row, ...change } : row)))
  return (
    <>
      {props.rows.map((row, i) => (
        <div className="edit-row" key={i}>
          <input
            className="in in-sm"
            aria-label={props.label}
            maxLength={props.labelMax}
            placeholder={props.label}
            value={row.label}
            onChange={(e) => set(i, { label: e.target.value })}
          />
          <input
            className="in in-sm"
            aria-label={`${props.value}: ${row.label || props.what}`}
            maxLength={240}
            placeholder={props.value}
            value={row.value}
            onChange={(e) => set(i, { value: e.target.value })}
          />
          <button type="button" className="icon-b" aria-label={`Remove ${row.label || props.what}`} onClick={() => props.onChange(props.rows.filter((_, j) => j !== i))}>
            <Icon name="close" size={15} />
          </button>
        </div>
      ))}
      {props.rows.length < 8 && (
        <button type="button" className="link small" style={{ marginTop: 6 }} onClick={() => props.onChange([...props.rows, { label: '', value: '' }])}>
          Add {props.what}
        </button>
      )}
    </>
  )
}

const filled = (rows: Pair[]) => rows.map((r) => ({ label: r.label.trim(), value: r.value.trim() })).filter((r) => r.label && r.value)

/** The inputs behind one section's Edit. An empty box means "not decided yet"; "none" means no. */
function SectionForm(props: { section: SectionKey; brief: Brief; busy: boolean; onSave: (next: Brief) => void; onCancel: () => void }) {
  const { brief } = props
  const [users, setUsers] = useState<Pair[]>(() => brief.users.map((u) => ({ label: u.role, value: u.does })))
  const [features, setFeatures] = useState<Pair[]>(() => brief.features.map((f) => ({ label: f.name, value: f.detail })))
  const [rules, setRules] = useState<Pair[]>(() => brief.rules.map((r) => ({ label: r.name, value: r.detail })))
  const [services, setServices] = useState(brief.services)
  const [tables, setTables] = useState(brief.tables.join(', '))

  const service = (label: string, key: 'sms' | 'email') => (
    <label className="edit-row">
      <span className="mut">{label}</span>
      <input
        className="in in-sm"
        maxLength={240}
        placeholder="What is sent and when, or “none”"
        value={services[key] ?? ''}
        onChange={(e) => setServices({ ...services, [key]: e.target.value || null })}
      />
      <span />
    </label>
  )

  const body = {
    users: <Pairs rows={users} onChange={setUsers} what="a kind of user" label="Who" value="What they can do" labelMax={40} />,
    features: <Pairs rows={features} onChange={setFeatures} what="something it does" label="Name" value="What happens" labelMax={60} />,
    rules: <Pairs rows={rules} onChange={setRules} what="a rule" label="Rule" value="What it says" labelMax={60} />,
    services: (
      <>
        <label className="edit-row">
          <span className="mut">Payments</span>
          <select
            className="in in-sm"
            value={services.payments ?? ''}
            onChange={(e) => setServices({ ...services, payments: (e.target.value || null) as Brief['services']['payments'] })}
          >
            <option value="">Not set</option>
            {paymentProviders.map((p) => (
              <option key={p} value={p}>
                {paymentLabels[p]}
              </option>
            ))}
          </select>
          <span />
        </label>
        {service('SMS', 'sms')}
        {service('Email', 'email')}
      </>
    ),
    data: (
      <label className="edit-row">
        <span className="mut">Keeps track of</span>
        <input className="in in-sm" placeholder="Clients, Services, Bookings" value={tables} onChange={(e) => setTables(e.target.value)} />
        <span />
      </label>
    ),
  }[props.section]

  const tidy = (): Brief => ({
    ...brief,
    users: filled(users).map((r) => ({ role: r.label, does: r.value })),
    features: filled(features).map((r) => ({ name: r.label, detail: r.value })),
    rules: filled(rules).map((r) => ({ name: r.label, detail: r.value })),
    services: { ...services, sms: services.sms?.trim() || null, email: services.email?.trim() || null },
    tables: tables
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
  })

  return (
    <form
      style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}
      onSubmit={(e) => {
        e.preventDefault()
        props.onSave(tidy())
      }}
    >
      {body}
      <div className="row end" style={{ marginTop: 10 }}>
        <button type="button" className="b b-sm bq" onClick={props.onCancel}>
          Cancel
        </button>
        <button className="b b-sm bp" disabled={props.busy}>
          Save
        </button>
      </div>
    </form>
  )
}
