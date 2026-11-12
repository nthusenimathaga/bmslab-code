import { REPORT_MAX } from '@bms/shared/admin'
import { createFileRoute } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { api } from '../lib/api'
import { useAction } from '../lib/hooks'

// "Report a problem": anyone can tell BMS Lab about an app it hosts. No sign-in.
export const Route = createFileRoute('/report')({
  ssr: false,
  validateSearch: (search): { address?: string } => (typeof search.address === 'string' ? { address: search.address } : {}),
  head: () => ({ meta: [{ title: 'Report a problem · BMS Lab' }] }),
  component: Report,
})

function Report() {
  const { address: given } = Route.useSearch()
  const [address, setAddress] = useState(given ?? '')
  const [what, setWhat] = useState('')
  const [contact, setContact] = useState('')
  const [sent, setSent] = useState(false)
  const action = useAction()

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (await action.run(() => api('/report', { body: { address, what, contact: contact.trim() || undefined } }))) setSent(true)
  }

  return (
    <main className="doc" style={{ maxWidth: 520 }}>
      <header>
        <a href="/" aria-label="BMS Lab">
          <img src="/logo.png" alt="BMS Lab" style={{ height: 24, width: 'auto', display: 'block' }} />
        </a>
      </header>
      <h1>Report a problem</h1>
      {sent ? (
        <p role="status">Thank you. A person at BMS Lab will look at your report.</p>
      ) : (
        <>
          <p>BMS Lab hosts apps for small businesses. If one of them is misleading, is sending you messages you did not ask for, or is doing something it should not, tell us here.</p>
          <form onSubmit={send}>
            <label className="lab">
              Address of the app
              <input className="in" required maxLength={300} placeholder="name.bmslab.site" value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="lab">
              What is wrong
              <textarea className="in" required rows={5} minLength={10} maxLength={REPORT_MAX} value={what} onChange={(e) => setWhat(e.target.value)} />
            </label>
            <label className="lab">
              Your email or phone number, if we may contact you
              <input className="in" maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} />
            </label>
            <Problem>{action.error}</Problem>
            <button className="b bp b-lg" disabled={action.busy}>
              Send report
            </button>
          </form>
        </>
      )}
    </main>
  )
}
