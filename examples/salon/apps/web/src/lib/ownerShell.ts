import type { AppShellProps } from '@app/ui'
import manifest from '../../../../manifest.json'
import { useSession } from './session'

type Section = 'today' | 'services'

/** What every owner page hands to AppShell: the salon's name, its sections and who is signed in. */
export function useOwnerShell(current: Section): Pick<AppShellProps, 'brand' | 'nav' | 'user'> {
  const { user, signOut } = useSession()
  return {
    brand: manifest.name,
    nav: [
      { label: 'Today', href: '/owner', icon: 'calendar', current: current === 'today' },
      { label: 'Services', href: '/owner/services', icon: 'tag', current: current === 'services' },
    ],
    user: user ? { name: user.name ?? 'Owner', detail: user.role === 'owner' ? 'Owner' : 'Staff', onSignOut: signOut } : undefined,
  }
}
