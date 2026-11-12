import { useRouter } from '@tanstack/react-router'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { Popup } from '../../workspace/components/Popup'

/** Deleting an app that is still a brief or a plan. Nothing is built yet, so a plain yes is enough. */
export function DeleteDraft({ appId, name, onClose }: { appId: string; name: string; onClose: () => void }) {
  const router = useRouter()
  const action = useAction()
  const remove = async () => {
    if (!(await action.run(() => api(`/apps/${appId}/dashboard/delete`, { body: { name } })))) return
    await router.invalidate()
    await router.navigate({ to: '/' })
  }
  return (
    <Popup title={`Delete ${name}?`} slim onClose={onClose}>
      <p className="mut" style={{ marginTop: 10, lineHeight: 1.6 }}>
        Its summary and build steps are removed from your apps list.
      </p>
      <div style={{ marginTop: 12 }}>
        <Problem>{action.error}</Problem>
      </div>
      <div className="row end" style={{ marginTop: 20 }}>
        <button type="button" className="b" onClick={onClose}>
          Cancel
        </button>
        <button className="b bp" style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={action.busy} onClick={remove}>
          Delete app
        </button>
      </div>
    </Popup>
  )
}
