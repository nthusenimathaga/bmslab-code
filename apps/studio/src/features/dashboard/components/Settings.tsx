import type { ExportState, Settings as SettingsData } from '@bms/shared/dashboard'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Head, Waiting } from './parts'

/** The app's names, a copy of its data, and pausing it. These belong to the app, not to Test or Live. */
export function Settings({ appId, env, canEdit }: SectionProps) {
  const path = `/apps/${appId}/dashboard`
  const { data, refusal, reload } = useLoad<SettingsData>(`${path}/settings`)
  return (
    <>
      <Head title="Settings" />
      {data ? <SettingsForm path={path} env={env} canEdit={canEdit} settings={data} reload={reload} /> : <Waiting refusal={refusal} />}
    </>
  )
}

function SettingsForm(props: { path: string; env: 'test' | 'live'; canEdit: boolean; settings: SettingsData; reload: () => Promise<void> }) {
  const { path, env, settings, reload } = props
  const router = useRouter()
  const [name, setName] = useState(settings.name)
  const [businessName, setBusinessName] = useState(settings.businessName)
  const [saved, setSaved] = useState(false)
  const general = useAction()
  const action = useAction()
  const exported = settings.export
  const envName = env === 'live' ? 'Live' : 'Test'

  // An export takes a moment to write; look again until it is ready.
  useEffect(() => {
    if (exported?.status !== 'running') return
    const timer = setInterval(() => void reload(), 2000)
    return () => clearInterval(timer)
  }, [exported?.status, reload])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const ok = await general.run(() => api(`${path}/settings`, { method: 'PATCH', body: { name, businessName } }))
    if (!ok) return
    setSaved(true)
    // The app's name is in the bar above too.
    await Promise.all([reload(), router.invalidate()])
  }

  const act = (work: () => Promise<unknown>) =>
    action.run(async () => {
      await work()
      await reload()
    })

  return (
    <>
      <section className="card narrow" style={{ marginTop: 18, padding: '18px 20px' }}>
        <h2 className="h2">General</h2>
        <form onSubmit={save}>
          <div className="fields2">
            <label className="lab">
              App name
              <input className="in" required maxLength={60} disabled={!props.canEdit} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="lab">
              Business name on messages and receipts
              <input className="in" required maxLength={60} disabled={!props.canEdit} value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            </label>
            <label className="lab">
              Time zone
              <select className="in" disabled>
                <option>South Africa (SAST)</option>
              </select>
            </label>
            <label className="lab">
              Currency
              <select className="in" disabled>
                <option>Rand (ZAR)</option>
              </select>
            </label>
          </div>
          <Problem>{general.error}</Problem>
          {props.canEdit && (
            <div className="row end" style={{ marginTop: 16 }}>
              {saved && <span className="sub">Saved. Messages use the new name now; the app shows it from its next version.</span>}
              <button className="b bp" disabled={general.busy}>
                Save
              </button>
            </div>
          )}
        </form>
      </section>

      <Problem>{action.error}</Problem>
      <section className="card narrow rows">
        <div className="srow">
          <span>
            <b>Export all data</b>
            <span className="sub">
              Every table as CSV, plus uploaded files, in one download. This exports your {envName} data. {exportNote(exported)}
            </span>
          </span>
          {exported?.status === 'done' && exported.expiresAt && (
            <a className="b" href={`/api${path}/exports/${exported.id}`} download data-testid="export-download">
              Download
            </a>
          )}
          {props.canEdit && (
            <button className="b" disabled={action.busy || exported?.status === 'running'} onClick={() => act(() => api<ExportState>(`${path}/export?env=${env}`, { method: 'POST' }))}>
              {exported?.status === 'running' ? 'Preparing…' : 'Export'}
            </button>
          )}
        </div>
      </section>

      {settings.canManage && (
        <>
          <h2 className="h2 risky">Danger zone</h2>
          <section className="card narrow rows risky" style={{ marginTop: 10 }}>
            <div className="srow">
              <span>
                <b>{settings.paused ? 'The app is paused' : 'Pause the app'}</b>
                <span className="sub">
                  {settings.paused ? 'Customers see a “taking a break” page. Your data is kept.' : 'Customers see a “taking a break” page. Data is kept. Resume any time.'}
                </span>
              </span>
              <button className="b" disabled={action.busy} onClick={() => act(() => api(`${path}/pause`, { body: { paused: !settings.paused } }))}>
                {settings.paused ? 'Resume' : 'Pause'}
              </button>
            </div>
          </section>
        </>
      )}
    </>
  )
}

function exportNote(exported: ExportState | null): string {
  if (!exported) return ''
  if (exported.status === 'running') return 'Your export is being prepared.'
  if (exported.status === 'failed') return 'The last export did not finish. Try again.'
  const until = exported.expiresAt ? new Date(exported.expiresAt) : null
  if (!until || until.getTime() < Date.now()) return ''
  const env = exported.env === 'live' ? 'Live' : 'Test'
  return `Your ${env} export is ready until ${until.toLocaleString('en-ZA', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}.`
}
