import { paymentLabels, paymentProviders, type Brief, type BriefSection } from '@bms/shared/brief'
import { useState } from 'react'
import { Pairs, type Pair } from './Pairs'

const filled = (rows: Pair[]) => rows.map((r) => ({ label: r.label.trim(), value: r.value.trim() })).filter((r) => r.label && r.value)

/** The inputs behind one section's Edit. An empty box means "not decided yet"; "none" means no. */
export function SectionForm(props: { section: BriefSection['key']; brief: Brief; busy: boolean; onSave: (next: Brief) => void; onCancel: () => void }) {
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
        placeholder="What is sent and when (or “none”)"
        value={services[key] ?? ''}
        onChange={(e) => setServices({ ...services, [key]: e.target.value || null })}
      />
      <span />
    </label>
  )

  const body = {
    users: <Pairs rows={users} onChange={setUsers} what="type of user (e.g. Driver, Client)" label="Who" value="What they can do" labelMax={40} />,
    features: <Pairs rows={features} onChange={setFeatures} what="feature" label="Feature" value="What it does" labelMax={60} />,
    rules: <Pairs rows={rules} onChange={setRules} what="a rule" label="Rule" value="Details" labelMax={60} />,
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
