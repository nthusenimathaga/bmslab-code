import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
import { BusinessFields } from '../features/onboarding/components/BusinessFields'
import { api } from '../lib/api'
import { useAction } from '../lib/hooks'
import { fromE164, toE164 } from '../lib/phone'

export const Route = createFileRoute('/_app/settings')({
  component: Settings,
})

/** Workspace settings: the business's details, which an owner can change. */
function Settings() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const workspace = me.workspace
  const owner = me.role === 'owner'
  const [name, setName] = useState(workspace?.name ?? '')
  const [type, setType] = useState(workspace?.businessType ?? '')
  const [town, setTown] = useState(workspace?.town ?? '')
  const [phone, setPhone] = useState(() => fromE164(workspace?.phone ?? null))
  const [saved, setSaved] = useState(false)
  const action = useAction()

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const number = toE164(phone.national, phone.iso)
    if (!number) return action.setError('Please check this phone number.')
    if (await action.run(() => api('/workspace', { method: 'PATCH', body: { name, businessType: type, town, phone: number } }))) {
      setSaved(true)
      await router.invalidate()
    }
  }

  return (
    <div className="page">
      <TopBar me={me} current="settings" />
      <div className="scroll">
        <main className="main w-720" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h1 style={{ marginBottom: 4 }}>Settings</h1>

          <section className="card" aria-labelledby="business">
            <h2 className="h2" id="business">
              Business details
            </h2>
            <p className="sub" style={{ marginTop: 4 }}>
              Shown on receipts, your privacy notice and the messages your apps send.
            </p>
            <form onSubmit={save} style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <fieldset disabled={!owner || action.busy} style={{ margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <BusinessFields name={name} type={type} town={town} phone={phone} onName={setName} onType={setType} onTown={setTown} onPhone={setPhone} />
              </fieldset>
              <Problem>{action.error}</Problem>
              <div className="row end">
                {owner ? (
                  <>
                    {saved && <span className="sub">Saved</span>}
                    <button className="b bp" disabled={action.busy}>
                      Save
                    </button>
                  </>
                ) : (
                  <span className="sub">Only an Owner can change these.</span>
                )}
              </div>
            </form>
          </section>
        </main>
      </div>
    </div>
  )
}
