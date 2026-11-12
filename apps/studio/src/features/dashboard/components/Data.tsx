import type { DataRows, DataTables, RowValues } from '@bms/shared/dashboard'
import { useState, type FormEvent } from 'react'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { cellText, heading } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import { Popup } from '../../workspace/components/Popup'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Head, Search, Tabs, ViewOnly, Waiting } from './parts'

const PAGE = 50
type Row = DataRows['rows'][number]

/** The app's own tables. In Test a row can be added or changed; in Live they can only be read. */
export function Data({ appId, env, canChange }: SectionProps) {
  const base = `/apps/${appId}/dashboard/data`
  const tables = useLoad<DataTables>(`${base}?env=${env}`)
  const [picked, setPicked] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  // The row being changed, or 'new' while one is being added.
  const [editing, setEditing] = useState<Row | 'new' | null>(null)

  const table = tables.data?.tables.find((t) => t.name === picked)?.name ?? tables.data?.tables[0]?.name ?? null
  const rows = useLoad<DataRows>(table ? `${base}/${table}?env=${env}&q=${encodeURIComponent(search)}&offset=${offset}` : `${base}?env=${env}`)
  const page = table && rows.data && 'rows' in rows.data ? rows.data : null

  const pick = (name: string) => {
    setPicked(name)
    setSearch('')
    setOffset(0)
  }

  if (!tables.data) {
    return (
      <>
        <Head title="Database" env={env} />
        <Waiting refusal={tables.refusal} />
      </>
    )
  }
  if (!table) {
    return (
      <>
        <Head title="Database" env={env} />
        <p className="quiet">No data lists created yet.</p>
      </>
    )
  }

  return (
    <>
      <Head title="Database" env={env} />
      <Tabs
        label="Tables"
        value={table}
        onPick={pick}
        options={tables.data.tables.map((t) => ({
          id: t.name,
          label: (
            <>
              {heading(t.name)} <small>{t.rows}</small>
            </>
          ),
        }))}
      />

      <div className="bar-row" style={{ marginTop: 14 }}>
        <Search
          label="Search"
          value={search}
          onChange={(value) => {
            setSearch(value)
            setOffset(0)
          }}
        />
        <a className="b right" href={`/api${base}/${table}/export?env=${env}`} download>
          Export
        </a>
        {env === 'live' ? (
          <ViewOnly />
        ) : (
          canChange && (
            <button className="b bp" onClick={() => setEditing('new')}>
              Add record
            </button>
          )
        )}
      </div>

      {page ? (
        <>
          <div className="tw">
            <table className="t" data-testid="rows">
              <thead>
                <tr>
                  {page.columns.map((c) => (
                    <th key={c.name} scope="col">
                      {heading(c.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row, i) => {
                  const canOpen = canChange && page.key !== null
                  return (
                    <tr
                      key={page.key ? String(row[page.key]) : i}
                      className={canOpen ? 'choose' : undefined}
                      tabIndex={canOpen ? 0 : undefined}
                      onClick={canOpen ? () => setEditing(row) : undefined}
                      onKeyDown={canOpen ? (e) => e.key === 'Enter' && setEditing(row) : undefined}
                    >
                      {page.columns.map((c, n) => (
                        <td key={c.name} className={n === 0 ? 'strong cut' : 'mut cut'} title={row[c.name] === null ? undefined : String(row[c.name])}>
                          {cellText(row[c.name] ?? null)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="row between foot">
            <p className="sub">
              {page.total ? `${offset + 1}–${offset + page.rows.length} of ${page.total}` : search ? 'No matches.' : 'No records yet.'}
            </p>
            {page.total > PAGE && (
              <span className="row">
                <button className="b" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                  Earlier
                </button>
                <button className="b" disabled={offset + PAGE >= page.total} onClick={() => setOffset(offset + PAGE)}>
                  Later
                </button>
              </span>
            )}
          </div>
        </>
      ) : (
        <Waiting refusal={rows.refusal} />
      )}

      {editing && page && (
        <RowForm
          path={`${base}/${table}`}
          env={env}
          table={table}
          page={page}
          row={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await Promise.all([rows.reload(), tables.reload()])
          }}
        />
      )}
    </>
  )
}

/** Add a row, or change one. The database itself checks what is typed, as it does for the app. */
function RowForm(props: { path: string; env: string; table: string; page: DataRows; row: Row | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const { page, row } = props
  const columns = page.columns.filter((c) => row === null || c.name !== page.key)
  const [values, setValues] = useState<RowValues>(() => Object.fromEntries(columns.map((c) => [c.name, row?.[c.name] == null ? '' : String(row[c.name])])))
  const action = useAction()

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await action.run(() =>
      row === null
        ? api(`${props.path}?env=${props.env}`, { body: values })
        : api(`${props.path}/${encodeURIComponent(String(row[page.key!]))}?env=${props.env}`, { method: 'PATCH', body: values }),
    )
    if (ok) await props.onSaved()
  }

  return (
    <Popup title={row === null ? `Add to ${heading(props.table)}` : `Edit record in ${heading(props.table)}`} onClose={props.onClose}>
      <form onSubmit={save}>
        <div className="rowform">
          {columns.map((c) => (
            <label className="lab" key={c.name}>
              <span>
                {heading(c.name)} <small>{c.required ? c.type : `${c.type} · optional`}</small>
              </span>
              <input className="in in-sm" value={values[c.name] ?? ''} onChange={(e) => setValues({ ...values, [c.name]: e.target.value })} />
            </label>
          ))}
        </div>
        <Problem>{action.error}</Problem>
        <div className="row end">
          <button type="button" className="b" onClick={props.onClose}>
            Cancel
          </button>
          <button className="b bp" disabled={action.busy}>
            {row === null ? 'Add record' : 'Save'}
          </button>
        </div>
      </form>
    </Popup>
  )
}
