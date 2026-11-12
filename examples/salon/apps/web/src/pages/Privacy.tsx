import { PrivacyNotice, PublicShell, type PrivacyRequest } from '@app/ui'
import { useState } from 'react'
import { HeaderActions } from '../lib/HeaderActions'
import { api, useApi, type ApiError } from '../lib/api'
import { salon } from '../lib/salon'

/** The salon's privacy notice, as its owner wrote it, and where a customer asks about their own data. */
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
    <PublicShell brand={salon.name} actions={<HeaderActions />} width="narrow">
      {data && (
        <PrivacyNotice business={data.business} notice={data.notice} signedIn={data.signedIn} signInHref="/sign-in?next=/privacy" onRequest={ask} sent={sent} loading={busy} error={error} />
      )}
    </PublicShell>
  )
}
