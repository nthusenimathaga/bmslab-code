import { PrivacyNotice, PublicShell, type PrivacyRequest } from '@app/ui'
import { useState } from 'react'
import manifest from '../../../../manifest.json'
import { api, useApi, type ApiError } from '../lib/api'

/** The privacy notice the owner wrote on their dashboard, and where a person asks about their own data. */
export default function Privacy() {
  const { data } = useApi<{ business: string; notice: string | null; signedIn: boolean }>('/api/privacy')
  const [sent, setSent] = useState<PrivacyRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const ask = async (kind: PrivacyRequest) => {
    setBusy(true)
    setError(undefined)
    try {
      await api('/api/privacy/requests', { body: { kind } })
      setSent(kind)
    } catch (err) {
      setError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <PublicShell brand={manifest.name} width="narrow">
      {data && <PrivacyNotice business={data.business} notice={data.notice} signedIn={data.signedIn} onRequest={ask} sent={sent} loading={busy} error={error} />}
    </PublicShell>
  )
}
