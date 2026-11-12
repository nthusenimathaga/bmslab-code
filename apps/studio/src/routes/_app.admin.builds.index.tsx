import type { BuildRow } from '@bms/shared/admin'
import { createFileRoute } from '@tanstack/react-router'
import { api } from '../lib/api'
import { BuildsTable } from './_app.admin.index'

export const Route = createFileRoute('/_app/admin/builds/')({
  loader: () => api<BuildRow[]>('/admin/builds'),
  component: Builds,
})

function Builds() {
  const builds = Route.useLoaderData()
  return (
    <>
      <h1>Builds</h1>
      <p className="mut small" style={{ margin: '4px 0 24px' }}>
        Active builds and failures from the last 24h. Open one to see its build steps and log.
      </p>
      <BuildsTable builds={builds} />
    </>
  )
}
