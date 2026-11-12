import type { Overview as OverviewData } from '@bms/shared/dashboard'
import { ago, bytes, rand, when } from '../../../lib/format'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Waiting } from './parts'

const count = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-US'))
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const shortDay = (d: Date) => d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })
export const logTone = (type: string) => (type === 'error' ? 'red' : type === 'payment' ? 'green' : type === 'sign-in' ? 'grey' : 'navy')

/** How the app is doing, in plain words: whether it is open, who came, its own figures and what happened lately. */
export function Overview({ appId, env }: SectionProps) {
  const { data, refusal } = useLoad<OverviewData>(`/apps/${appId}/dashboard/overview?env=${env}`)
  if (!data) {
    return (
      <>
        <Head title="Overview" env={env} />
        <Waiting refusal={refusal} />
      </>
    )
  }

  // The last 14 days, oldest first. A day the app has no row for counts as none.
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 24 * 60 * 60 * 1000))
  const byDay = new Map(data.series?.points.map((p) => [p.day, p.value]))
  const values = days.map((d) => byDay.get(dayKey(d)) ?? 0)
  const top = Math.max(1, ...values)

  return (
    <>
      <Head title="Overview" env={env}>
        <span className="sub">Last 7 days</span>
      </Head>

      <p className="state-line">
        <Dot tone={data.status.ok ? 'green' : 'orange'} />
        {data.status.text}
        {data.changedAt && <span className="sub">Last changed {ago(data.changedAt).toLowerCase()}</span>}
      </p>

      <div className="kpis" data-testid="kpis">
        <div>
          <p className="sub">Total opens</p>
          <b>{count(data.visits)}</b>
        </div>
        <div>
          <p className="sub">Unique visitors</p>
          <b>{count(data.visitors)}</b>
        </div>
        {data.users !== null && (
          <div>
            <p className="sub">Signed-up users</p>
            <b>{count(data.users)}</b>
          </div>
        )}
        {data.figures.map((f) => (
          <div key={f.label}>
            <p className="sub">{f.label}</p>
            <b>{f.value === null ? '—' : f.format === 'rand' ? rand(f.value) : count(f.value)}</b>
          </div>
        ))}
        <div>
          <p className="sub">Storage used</p>
          <b>{bytes(data.spaceBytes)}</b>
        </div>
      </div>

      {data.series && (
        <section className="card">
          <div className="row between">
            <h2 className="h2">{data.series.label}</h2>
            <span className="sub">14 days</span>
          </div>
          <div className="chart" role="img" aria-label={`${data.series.label} for the last 14 days, between ${Math.min(...values)} and ${Math.max(...values)} a day`}>
            {values.map((v, i) => (
              <span key={i} style={{ height: `${Math.round((v / top) * 100)}%` }} />
            ))}
          </div>
          <div className="chart-ends sub">
            <span>{shortDay(days[0]!)}</span>
            <span>Today</span>
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="h2">Latest</h2>
        {data.activity.length ? (
          <ul className="lines">
            {data.activity.map((a, i) => (
              <li key={i}>
                <span>
                  <Dot tone={logTone(a.type)} />
                  {a.text}
                </span>
                <span className="sub">{when(a.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sub" style={{ marginTop: 10 }}>
            Nothing has happened in the last 7 days.
          </p>
        )}
      </section>

      <section className="card" data-testid="health">
        <h2 className="h2">Health</h2>
        <ul className="lines">
          {data.health.map((h) => (
            <li key={h.name}>
              <span>
                <Dot tone={h.ok === null ? 'grey' : h.ok ? 'green' : 'orange'} />
                {h.name}
              </span>
              <span className="sub">
                {h.text}
                {h.at && ` · ${ago(h.at)}`}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
