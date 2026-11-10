import { businessTypes } from '@bms/shared/studio'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import type { CountryCode } from 'libphonenumber-js/min'
import { useState, type FormEvent } from 'react'
import { api, loadMe } from '../lib/api'
import { PhoneField, toE164 } from '../lib/phone'
import { Icon, Problem, useAction } from '../lib/ui'

// First sign-in setup: the owner describes the business, and everyone agrees to the terms.
export const Route = createFileRoute('/welcome')({
  ssr: false,
  beforeLoad: async () => {
    const me = await loadMe()
    if (!me) throw redirect({ to: '/signin' })
    if (!me.needs.business && !me.needs.terms) throw redirect({ to: '/' })
    return { me }
  },
  component: Welcome,
})

function Welcome() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const [name, setName] = useState(me.workspace?.name === 'My business' ? '' : (me.workspace?.name ?? ''))
  const [type, setType] = useState<string>(businessTypes[0])
  const [town, setTown] = useState('')
  const [phone, setPhone] = useState<{ iso: CountryCode; national: string }>({ iso: 'ZA', national: '' })
  const [agreed, setAgreed] = useState(false)
  const action = useAction()
  const business = me.needs.business

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const number = toE164(phone.national, phone.iso)
    if (business && !number) return action.setError('That phone number does not look right for the country you chose.')
    const ok = await action.run(() =>
      api('/onboarding', {
        body: { ...(business && { businessName: name, businessType: type, town, phone: number }), acceptTerms: agreed },
      }),
    )
    if (ok) await router.navigate({ to: '/' })
  }

  const signOut = async () => {
    await api('/auth/signout', { method: 'POST' })
    await router.navigate({ to: '/signin' })
  }

  return (
    <div className="split">
      <section className="split-form">
        <img src="/logo.png" alt="BMS Lab" style={{ height: 26, width: 'auto', alignSelf: 'flex-start' }} />
        <div className="middle" style={{ padding: '40px 0' }}>
          <form className="wide" onSubmit={submit}>
            <div style={{ marginBottom: 6 }}>
              {business && <p className="small" style={{ color: 'var(--subtle)' }}>Step 1 of 2</p>}
              <h1 style={{ marginTop: 4 }}>{business ? 'Tell us about your business' : `Welcome to ${me.workspace?.name ?? 'BMS Lab'}`}</h1>
              <p className="mut" style={{ marginTop: 6 }}>
                {business ? 'This goes on receipts, your privacy notice and your domain.' : 'One thing before you start.'}
              </p>
            </div>
            {business && (
              <>
                <label className="lab">
                  Business name
                  <input className="in" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
                  <label className="lab">
                    What you do
                    <select className="in" value={type} onChange={(e) => setType(e.target.value)}>
                      {businessTypes.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label className="lab">
                    Town or city
                    <input className="in" required maxLength={80} value={town} onChange={(e) => setTown(e.target.value)} />
                  </label>
                </div>
                <div className="lab">
                  <label htmlFor="phone">Business phone</label>
                  <PhoneField id="phone" iso={phone.iso} national={phone.national} onChange={setPhone} />
                </div>
              </>
            )}
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)', cursor: 'pointer' }}>
              <input type="checkbox" className="ck" style={{ marginTop: 2, flex: 'none' }} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>I agree to the terms and the acceptable use policy, and confirm my apps will follow South African law.</span>
            </label>
            <Problem>{action.error}</Problem>
            <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={action.busy || !agreed}>
              Continue
            </button>
          </form>
        </div>
        <p className="sub">
          Signed in as {me.user.email} ·{' '}
          <button type="button" className="link" style={{ fontWeight: 400, textDecoration: 'underline' }} onClick={signOut}>
            Not you?
          </button>
        </p>
      </section>

      <section className="split-art setup-art">
        <div className="stage">
          <div className="photo">
            <div className="frame" role="img" aria-label="A salon owner at work">
              <svg viewBox="0 0 340 420" width="100%" height="100%" aria-hidden="true">
                <circle cx="170" cy="170" r="56" fill="#134D80" />
                <path d="M50 420c0-86 54-140 120-140s120 54 120 140z" fill="#134D80" />
              </svg>
            </div>
            <span className="badge" aria-hidden="true">
              <Icon name="calendar" size={18} stroke={1.8} />
            </span>
            <div className="pill paid" aria-hidden="true">
              R114 deposit paid
            </div>
            <div className="pill ready" aria-hidden="true">
              Your app is ready to try
            </div>
          </div>
        </div>
        <ol>
          <li>
            <span className="n">01</span>
            <span>
              <b>Your business</b>
              <small>About a minute</small>
            </span>
          </li>
          <li className="next">
            <span className="n">02</span>
            <span>
              <b>Your first app</b>
              <small>Describe it, or let us guide you</small>
            </span>
          </li>
        </ol>
      </section>
    </div>
  )
}
