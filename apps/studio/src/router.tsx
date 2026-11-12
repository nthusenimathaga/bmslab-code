import { createRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { ApiError } from './lib/api'
import { routeTree } from './routeTree.gen'

/** Shown when a page cannot load. A session that has ended goes back to sign-in instead. */
function LoadProblem({ error }: { error: unknown }) {
  const signedOut = error instanceof ApiError && error.status === 401
  // The admin console's twelve hours are up: its code is asked for again.
  const factor = error instanceof ApiError && error.code === 'second_factor'
  useEffect(() => {
    if (signedOut) window.location.assign('/signin')
    if (factor) window.location.assign('/admin/access')
  }, [signedOut, factor])
  if (signedOut || factor) return null
  return (
    <main className="center">
      <div className="start">
        <h1>Couldn’t load page</h1>
        <p className="mut" style={{ marginTop: 10 }} role="alert">
          {error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'}
        </p>
        <p style={{ marginTop: 24 }}>
          <a href="/">Back to your apps</a>
        </p>
      </div>
    </main>
  )
}

export function getRouter() {
  // A page's data is not kept once it is left, so coming back always shows what is saved now,
  // never an older copy that pages holding it in their own state would keep showing.
  return createRouter({ routeTree, scrollRestoration: true, defaultErrorComponent: LoadProblem, defaultGcTime: 0 })
}
