import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { api, type Me } from '../lib/api'
import { initials } from '../lib/format'
import { useDismiss } from '../lib/hooks'
import { Icon } from './Icon'

/** The avatar in the top bar, and the menu under it: who is signed in, their account, workspace settings and log out. */
export function AccountMenu({ me, current }: { me: Me; current: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))

  const logOut = async () => {
    await api('/auth/signout', { method: 'POST' })
    await router.navigate({ to: '/signin' })
  }

  return (
    <div className="acct" ref={ref} style={me.credits === null ? { marginLeft: 'auto' } : undefined}>
      <button className={`avatar${current || open ? ' on' : ''}`} aria-haspopup="menu" aria-expanded={open} aria-label="Account" onClick={() => setOpen(!open)}>
        {initials(me.user)}
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Account">
          <div className="who">
            <b title={me.user.name ?? undefined}>{me.user.name || 'Your account'}</b>
            <span title={me.user.email}>{me.user.email}</span>
          </div>
          <hr />
          <Link to="/account" role="menuitem" onClick={() => setOpen(false)}>
            <Icon name="user" size={15} />
            My account
          </Link>
          <Link to="/settings" role="menuitem" onClick={() => setOpen(false)}>
            <Icon name="sliders" size={15} />
            Settings
          </Link>
          <hr />
          <button role="menuitem" className="logout" onClick={logOut}>
            <Icon name="logout" size={15} />
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
