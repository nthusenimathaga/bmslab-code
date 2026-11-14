import type { BuildRow, Overview as OverviewData } from '@bms/shared/admin'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Meter, percent } from '../features/admin/parts'
import { api } from '../lib/api'
import { ago, rand, randRate } from '../lib/format'

export const Route = createFileRoute('/_app/admin/')({
  loader: () => api<OverviewData>('/admin/overview'),
  component: Overview,
})

export const buildState: Record<BuildRow['status'], { label: string; dot: string }> = {
  queued: { label: 'Queued', dot: 'dot' },
  running: { label: 'Building', dot: 'dot navy' },
  waiting: { label: 'Needs client', dot: 'dot orange' },
  paused: { label: 'Needs client', dot: 'dot orange' },
  done: { label: 'Done', dot: 'dot green' },
  failed: { label: 'Attention', dot: 'dot red' },
}

export function BuildsTable({ builds }: { builds: BuildRow[] }) {
  if (!builds.length) return <p className="mut small">No builds are running, and none failed in the last day.</p>
  return (
    <div className="tw">
      <table className="t" style={{ minWidth: 600 }}>
        <tbody>
          {builds.map((b) => (
            <tr key={b.id}>
              <td>
                <Link to="/admin/builds/$id" params={{ id: b.id }}>
                  {b.app}
                </Link>{' '}
                <span className="mut">· {b.workspace}</span>
              </td>
              <td className="mut">{b.title}</td>
              <td className="mut r num">
                {b.used} / {b.budget}
              </td>
              <td className="mut" style={{ whiteSpace: 'nowrap' }}>
                <span className={buildState[b.status].dot} />
                {buildState[b.status].label}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The rand to the dollar AI costs count at, and where it came from. */
const usdZar = (r: { rate: number; market: number | null; day: string | null; source: string }) =>
  r.source.startsWith('floor')
    ? `${randRate(r.rate)} a dollar (the floor)`
    : `${randRate(r.rate)} a dollar (market ${randRate(r.market!)} on ${r.day}${r.source === 'operator' ? ', set by hand' : ''})`

function Overview() {
  const o = Route.useLoaderData()
  const kpis = [
    ['Online apps', o.liveApps, `+${o.liveThisWeek} this week`],
    ['Builds running', o.buildsRunning, `${o.buildsQueued} queued`],
    ['Waiting for check', o.reviewsWaiting, o.oldestReview ? `Oldest ${ago(o.oldestReview).replace(' ago', '')}` : 'Nothing waiting'],
    ['Build usage today', rand(Math.round(o.buildingTodayCents)), `${o.workspacesToday} ${o.workspacesToday === 1 ? 'workspace' : 'workspaces'}`],
  ] as const
  const limits = [
    ['Emails this hour', `${o.emailThisHour} / ${o.emailCap}`],
    ['Bad email % (Bounce)', percent(o.bounceRate)],
    ['Spam report %', percent(o.complaintRate, 2)],
    ['Security log exported', o.auditExported ?? 'Not yet'],
    ['Last backup', o.lastBackup ? ago(o.lastBackup) : 'Not yet'],
    ['AI costs count at', usdZar(o.usdZar)],
    ['Rand rate read', o.usdZar.checkedAt ? ago(o.usdZar.checkedAt) : 'Not yet'],
  ] as const
  return (
    <>
      <h1>Overview</h1>
      <p className="mut small" style={{ marginTop: 4 }}>
        {o.nodes ? `${o.nodes.length} ${o.nodes.length === 1 ? 'server' : 'servers'}` : 'The servers’ figures can’t be read right now'}
      </p>

      <div className="kpis">
        {kpis.map(([label, value, note]) => (
          <div key={label}>
            <p>{label}</p>
            <p data-testid={`kpi-${label}`}>{value}</p>
            <p>{note}</p>
          </div>
        ))}
      </div>

      <div className="cols" style={{ gap: 32, marginTop: 32 }}>
        <section style={{ flex: '2 1 460px' }}>
          <h2 className="h2" style={{ marginBottom: 10 }}>
            Servers
          </h2>
          {o.nodes?.length ? (
            <div className="tw">
              <table className="t" style={{ minWidth: 460 }}>
                <thead>
                  <tr>
                    <th scope="col">Server</th>
                    <th scope="col">CPU</th>
                    <th scope="col">Memory</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {o.nodes.map((n) => (
                    <tr key={n.name}>
                      <td>
                        <b style={{ fontWeight: 500 }}>{n.name}</b> <span className="mut">· {n.roles}</span>
                      </td>
                      <td>
                        <Meter share={n.cpu} />
                      </td>
                      <td>
                        <Meter share={n.memory} />
                      </td>
                      <td className="mut" style={{ whiteSpace: 'nowrap' }}>
                        <span className={`dot ${!n.ready ? 'red' : (n.cpu ?? 0) >= 0.75 ? 'orange' : 'green'}`} />
                        {!n.ready ? 'Starting…' : (n.cpu ?? 0) >= 0.75 ? 'Busy' : 'Healthy'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mut small">Nothing has been measured yet. Stats show a few minutes after servers start.</p>
          )}
        </section>

        <section style={{ flex: '1 1 260px' }}>
          <h2 className="h2" style={{ marginBottom: 10 }}>
            Platform limits & records
          </h2>
          <dl className="facts">
            {limits.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section style={{ marginTop: 32 }}>
        <h2 className="h2" style={{ marginBottom: 10 }}>
          Builds
        </h2>
        <BuildsTable builds={o.builds} />
      </section>
    </>
  )
}
