import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { api, type Me } from '../lib/api'
import { useDismiss } from '../lib/hooks'
import { Icon } from './Icon'

/** The workspace's name in the top bar. Someone in more than one workspace gets a menu to move between them. */
export function WorkspaceName({ me }: { me: Me }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  if (!me.workspace) return null
  if (me.workspaces.length < 2) return <span style={{ fontWeight: 500 }}>{me.workspace.name}</span>

  const choose = async (workspaceId: string) => {
    setOpen(false)
    await api('/me/workspace', { body: { workspaceId } })
    await router.navigate({ to: '/' })
    await router.invalidate()
  }
  return (
    <div className="ws" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {me.workspace.name}
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {me.workspaces.map((w) => (
            <button key={w.id} role="menuitem" aria-current={w.id === me.workspace?.id} onClick={() => choose(w.id)}>
              {w.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
