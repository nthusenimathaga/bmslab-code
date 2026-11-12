import type { LogEntry } from '@bms/shared/dashboard'
import { useState } from 'react'
import { Icon } from '../../../components/Icon'
import { heading, when } from '../../../lib/format'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { logTone } from './Overview'
import { Dot, Head, Search, Segments, Waiting } from './parts'

const filters = [
  { id: '', label: 'All' },
  { id: 'errors', label: 'Errors' },
  { id: 'payments', label: 'Payments' },
  { id: 'messages', label: 'Messages' },
  { id: 'sign-ins', label: 'Sign-ins' },
]

/** What the app did and what went wrong, in plain words, for the last 30 days. */
export function Logs({ appId, env }: SectionProps) {
  const [type, setType] = useState('')
  const [search, setSearch] = useState('')
  const query = `env=${env}&type=${type}&q=${encodeURIComponent(search)}`
  const path = `/apps/${appId}/dashboard/logs`
  const { data, refusal } = useLoad<LogEntry[]>(`${path}?${query}`)

  return (
    <>
      <Head title="Activity History" env={env}>
        <a className="b" href={`/api${path}/download?${query}`} download>
          <Icon name="download" size={14} />
          Download
        </a>
      </Head>
      <div className="bar-row">
        <Segments label="Filter" value={type} onPick={setType} options={filters} />
        <span className="right">
          <Search label="Search" value={search} onChange={setSearch} />
        </span>
      </div>
      {data ? (
        <>
          <div className="tw">
            <table className="t" data-testid="logs">
              <thead>
                <tr>
                  <th scope="col" style={{ width: 140 }}>
                    Time
                  </th>
                  <th scope="col" style={{ width: 120 }}>
                    Type
                  </th>
                  <th scope="col">What happened</th>
                </tr>
              </thead>
              <tbody>
                {data.map((entry, i) => (
                  <tr key={i} className={entry.type === 'error' ? 'bad' : undefined}>
                    <td className="mono mut nowrap">{when(entry.at)}</td>
                    <td className="mut nowrap">
                      <Dot tone={logTone(entry.type)} />
                      {heading(entry.type)}
                    </td>
                    <td>{entry.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub foot">{data.length ? 'Kept for 30 days.' : 'Nothing here yet. Activity is kept for 30 days.'}</p>
        </>
      ) : (
        <Waiting refusal={refusal} />
      )}
    </>
  )
}
