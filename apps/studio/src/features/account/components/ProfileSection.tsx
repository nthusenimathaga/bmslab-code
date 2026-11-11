import { useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { PhoneInput } from '../../../components/PhoneInput'
import { Problem } from '../../../components/Problem'
import { api, type Me } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { fromE164, toE164 } from '../../../lib/phone'

/** The person's own details: their name and mobile number, and the email they sign in with. */
export function ProfileSection({ user }: { user: Me['user'] }) {
  const router = useRouter()
  const [name, setName] = useState(user.name ?? '')
  const [phone, setPhone] = useState(() => fromE164(user.phone))
  const [saved, setSaved] = useState(false)
  const profile = useAction()

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const number = phone.national.trim() ? toE164(phone.national, phone.iso) : null
    if (phone.national.trim() && !number) return profile.setError('That mobile number does not look right for the country you chose.')
    if (await profile.run(() => api('/me', { method: 'PATCH', body: { name, phone: number } }))) {
      setSaved(true)
      await router.invalidate()
    }
  }

  return (
    <section className="card" aria-labelledby="profile">
      <h2 className="h2" id="profile">
        Profile
      </h2>
      <form onSubmit={save}>
        <div className="fields">
          <label className="lab">
            Name
            <input className="in in-sm" required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="lab">
            <label htmlFor="mobile">Mobile</label>
            <PhoneInput id="mobile" iso={phone.iso} national={phone.national} onChange={setPhone} />
          </div>
          <label className="lab full">
            Email
            <input className="in in-sm" value={user.email} readOnly aria-describedby="email-help" style={{ background: 'var(--surface-2)' }} />
            <span id="email-help" className="sub" style={{ fontWeight: 400 }}>
              This is the address you sign in with.
            </span>
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <Problem>{profile.error}</Problem>
        </div>
        <div className="row end" style={{ marginTop: 14 }}>
          {saved && <span className="sub">Saved</span>}
          <button className="b bp" disabled={profile.busy}>
            Save
          </button>
        </div>
      </form>
    </section>
  )
}
