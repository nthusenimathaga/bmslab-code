import { NotFound, PublicShell } from '@app/ui'
import { HeaderActions } from '../lib/HeaderActions'
import { salon } from '../lib/salon'

export default function NotFoundPage() {
  return (
    <PublicShell brand={salon.name} actions={<HeaderActions />}>
      <NotFound homeHref="/" />
    </PublicShell>
  )
}
