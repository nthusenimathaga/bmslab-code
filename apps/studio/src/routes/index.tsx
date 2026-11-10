import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

export const Route = createFileRoute('/')({ component: Home })

type Health = { ok: boolean; postgres: { ok: boolean }; storage: { ok: boolean } }

// Placeholder until the studio is built in phase 3: shows that the page, the API,
// the database and object storage are all reachable.
function Home() {
  const [health, setHealth] = useState<Health | 'unreachable' | null>(null)

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth('unreachable'))
  }, [])

  const line = (label: string, ok: boolean | undefined) => (
    <li data-testid={label.toLowerCase()}>
      {label}: {ok === undefined ? 'checking' : ok ? 'ok' : 'failing'}
    </li>
  )
  const result = health && health !== 'unreachable' ? health : undefined

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>BMS Lab</h1>
      <ul>
        {line('API', health === null ? undefined : health !== 'unreachable')}
        {line('Database', result?.postgres.ok)}
        {line('Storage', result?.storage.ok)}
      </ul>
    </main>
  )
}
