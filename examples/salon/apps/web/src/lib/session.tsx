import type { User } from '@app/shared'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from './api'

type Session = {
  /** The signed-in person, null when nobody is, undefined while that is still being checked. */
  user: User | null | undefined
  setUser: (user: User | null) => void
  signOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

/** Knows who is signed in, for every page. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    api<{ user: User | null }>('/api/auth/me').then(
      (res) => setUser(res.user),
      () => setUser(null),
    )
  }, [])

  const signOut = useCallback(async () => {
    await api('/api/auth/sign-out', { method: 'POST' })
    setUser(null)
  }, [])

  return <SessionContext.Provider value={{ user, setUser, signOut }}>{children}</SessionContext.Provider>
}

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession needs SessionProvider above it')
  return session
}

export const isStaff = (user: User | null | undefined) => user?.role === 'owner' || user?.role === 'staff'
