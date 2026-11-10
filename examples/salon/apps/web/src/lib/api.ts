import { useCallback, useEffect, useState } from 'react'

/** The server answered with an error. `code` is a short stable name; `message` is for people. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Call the app's own API. Sends and reads JSON; throws ApiError when the server refuses. */
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = options.body !== undefined
  const res = await fetch(path, {
    method: options.method ?? (hasBody ? 'POST' : 'GET'),
    headers: hasBody ? { 'content-type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  }).catch(() => {
    throw new ApiError(0, 'offline', 'Could not reach the server. Check your connection and try again.')
  })
  const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null
  if (!res.ok) {
    throw new ApiError(res.status, data?.code ?? 'error', data?.message ?? 'Something went wrong. Try again.')
  }
  return data as T
}

export type Loaded<T> = { data: T | undefined; error: ApiError | undefined; loading: boolean; reload: () => void }

/** Load something from the API when a page opens. Pass null to wait. */
export function useApi<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<{ data?: T; error?: ApiError; loading: boolean }>({ loading: path !== null })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (path === null) return
    let current = true
    setState((s) => ({ ...s, loading: true }))
    api<T>(path).then(
      (data) => current && setState({ data, loading: false }),
      (error: ApiError) => current && setState({ error, loading: false }),
    )
    return () => {
      current = false
    }
  }, [path, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data: state.data, error: state.error, loading: state.loading, reload }
}
