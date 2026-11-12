import kitCss from '@app/ui/styles.css?url'
import { styleRules, type Theme } from '@bmslab/sdk/manifest'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { DesignOptions } from '../features/design/components/DesignOptions'
import { DesignPreview } from '../features/design/components/DesignPreview'
import { sampleFor } from '../features/design/sample'
import { api, type AppDetail } from '../lib/api'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/apps/$appId/design')({
  // The preview is drawn with the same kit the owner's app uses, so its stylesheet comes too.
  head: () => ({ links: [{ rel: 'stylesheet', href: kitCss }] }),
  loader: ({ params }) => api<AppDetail>(`/apps/${params.appId}`),
  component: Design,
})

const startingLook: Theme = { style: 'minimal', primary: '#18181B', font: styleRules.minimal.font, mode: 'light', sidebar: 'light' }

/**
 * The Design screen: the look of the owner's app, with a live preview. Before the first build it
 * sits between the App Summary and the Build Steps; afterwards it is reached from the app and a
 * saved look becomes a new version in Test.
 */
function Design() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const app = Route.useLoaderData()
  const [theme, setTheme] = useState<Theme>((app.theme as Theme | null) ?? startingLook)
  const [mode, setMode] = useState<'light' | 'dark'>(theme.mode === 'dark' ? 'dark' : 'light')
  const [saved, setSaved] = useState(false)
  const action = useAction()
  const name = app.brief.data.appName ?? app.name
  const planning = !app.built && !app.brief.locked
  const sample = useMemo(() => sampleFor(app.brief.data, name), [app.brief.data, name])

  const change = (next: Theme) => {
    setTheme(next)
    setSaved(false)
    // Choosing how the app opens shows that mode straight away.
    if (next.mode !== theme.mode && next.mode !== 'system') setMode(next.mode)
  }

  const save = () => api<{ applying: boolean; chatId?: string }>(`/apps/${appId}/design`, { method: 'PUT', body: { theme } })

  const saveAndPlan = async (keep: boolean) => {
    const ok = await action.run(async () => {
      if (keep) await save()
      await api(`/apps/${appId}/plan`, { method: 'POST' })
    })
    if (ok) await router.navigate({ to: '/apps/$appId/plan', params: { appId } })
  }

  // The Build Steps are already made: a new look is kept for the build, and the owner carries on there.
  const saveAndReturn = async (keep: boolean) => {
    const ok = await action.run(async () => {
      if (keep) await save()
    })
    if (ok) await router.navigate({ to: '/apps/$appId/plan', params: { appId } })
  }

  const saveOnly = async () => {
    let result: Awaited<ReturnType<typeof save>> | null = null
    const ok = await action.run(async () => {
      result = await save()
    })
    if (!ok || !result) return
    const done: { applying: boolean; chatId?: string } = result
    if (done.applying) await router.navigate({ to: '/apps/$appId', params: { appId }, search: { chat: done.chatId } })
    else setSaved(true)
  }

  return (
    <div className="page">
      {app.built ? (
        <header className="flow">
          <Link to="/apps/$appId" params={{ appId }} className="back" aria-label="Back to your app">
            <BackIcon />
          </Link>
          <span className="title">Design · {name}</span>
        </header>
      ) : (
        <FlowBar
          title={name}
          step="design"
          back={
            <Link to="/apps/$appId/brief" params={{ appId }} className="back" aria-label="Back to the App Summary">
              <BackIcon />
            </Link>
          }
        />
      )}
      <div className="dz">
        <aside className="dz-card" aria-label="Design">
          <div className="dz-head">
            <h1>Design</h1>
            <span className="sub">Change it any time</span>
          </div>
          <DesignOptions theme={theme} mode={mode} disabled={!app.canEdit || action.busy} onChange={change} />
          {app.canEdit && (
            <div className="dz-foot">
              <Problem>{action.error}</Problem>
              {saved && <p className="note note-ok">Saved.</p>}
              {app.built ? (
                <div className="row end">
                  <span className="sub">Goes to Test first</span>
                  <button className="b bp" disabled={action.busy} onClick={saveOnly}>
                    Save new look
                  </button>
                </div>
              ) : (
                <div className="row end">
                  <button className="b" disabled={action.busy} onClick={() => (planning ? saveAndPlan(false) : saveAndReturn(false))}>
                    Skip
                  </button>
                  <button className="b bp" disabled={action.busy} onClick={() => (planning ? saveAndPlan(true) : saveAndReturn(true))}>
                    Continue
                    <Icon name="chevronRight" size={15} stroke={2} />
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
        <DesignPreview sample={sample} theme={theme} mode={mode} onMode={setMode} />
      </div>
    </div>
  )
}
