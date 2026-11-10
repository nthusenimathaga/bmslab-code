import { createRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { ApiError } from './lib/api'
import { routeTree } from './routeTree.gen'

/** Shown when a page cannot load. A session that has ended goes back to sign-in instead. */
function LoadProblem({ error }: { error: unknown }) {
  const signedOut = error instanceof ApiError && error.status === 401
  useEffect(() => {
    if (signedOut) window.location.assign('/signin')
  }, [signedOut])
  if (signedOut) return null
  return (
    <main className="center">
      <div className="start">
        <h1>That didn’t load</h1>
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
  return createRouter({ routeTree, scrollRestoration: true, defaultErrorComponent: LoadProblem })
}
