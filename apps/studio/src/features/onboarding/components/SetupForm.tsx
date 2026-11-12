import { businessTypes } from '@bms/shared/studio'
import { useRouter } from '@tanstack/react-router'
import type { CountryCode } from 'libphonenumber-js/min'
import { useState, type FormEvent } from 'react'
import { Problem } from '../../../components/Problem'
import { api, type Me } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { toE164 } from '../../../lib/phone'
import { BusinessFields } from './BusinessFields'

/** The form for first setup: the business's details when the owner still owes them, and the terms. */
export function SetupForm({ me }: { me: Me }) {
  const router = useRouter()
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

  return (
    <form className="wide" onSubmit={submit}>
      <div style={{ marginBottom: 6 }}>
        {business && <p className="small" style={{ color: 'var(--subtle)' }}>Step 1 of 2</p>}
        <h1 style={{ marginTop: 4 }}>{business ? 'Tell us about your business' : `Welcome to ${me.workspace?.name ?? 'BMS Lab'}`}</h1>
        <p className="mut" style={{ marginTop: 6 }}>
          {business ? 'This goes on receipts, your privacy notice and your domain.' : 'One thing before you start.'}
        </p>
      </div>
      {business && (
        <BusinessFields name={name} type={type} town={town} phone={phone} onName={setName} onType={setType} onTown={setTown} onPhone={setPhone} />
      )}
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)', cursor: 'pointer' }}>
        <input type="checkbox" className="ck" style={{ marginTop: 2, flex: 'none' }} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          I agree to the{' '}
          <a href="/terms#service" target="_blank" rel="noreferrer">
            terms
          </a>
          , the{' '}
          <a href="/terms#acceptable-use" target="_blank" rel="noreferrer">
            acceptable use policy
          </a>{' '}
          and the{' '}
          <a href="/terms#operator" target="_blank" rel="noreferrer">
            operator agreement
          </a>
          , and confirm my apps will follow South African law.
        </span>
      </label>
      <Problem>{action.error}</Problem>
      <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={action.busy || !agreed}>
        Continue
      </button>
    </form>
  )
}
