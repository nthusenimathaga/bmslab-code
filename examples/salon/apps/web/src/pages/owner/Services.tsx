import type { Service } from '@app/shared'
import { AppShell, DataTable, ErrorState, PageHeader } from '@app/ui'
import { formatRand } from '@app/ui/formats'
import { Navigate } from 'react-router'
import { useApi } from '../../lib/api'
import { useOwnerShell } from '../../lib/ownerShell'
import { isStaff, useSession } from '../../lib/session'

export default function Services() {
  const { user } = useSession()
  const shell = useOwnerShell('services')
  const services = useApi<{ services: Service[] }>('/api/services')

  if (user === undefined) return null
  if (!user) return <Navigate to="/sign-in?next=/owner/services" replace />
  if (!isStaff(user)) return <Navigate to="/" replace />

  return (
    <AppShell {...shell}>
      <PageHeader title="Services" description="What customers can book, how long each takes and what it costs." />
      {services.error ? (
        <ErrorState description={services.error.message} onRetry={services.reload} />
      ) : (
        <DataTable
          caption="Services"
          rows={services.data?.services ?? []}
          rowKey={(s) => s.id}
          loading={services.loading}
          empty="No services yet."
          columns={[
            { key: 'name', header: 'Service', rowHeader: true, cell: (s) => s.name, sortValue: (s) => s.name },
            { key: 'minutes', header: 'Minutes', align: 'end', cell: (s) => s.minutes, sortValue: (s) => s.minutes },
            { key: 'price', header: 'Price', align: 'end', cell: (s) => formatRand(s.priceCents), sortValue: (s) => s.priceCents },
          ]}
        />
      )}
    </AppShell>
  )
}
