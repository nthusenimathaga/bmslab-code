import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../../lib/api'

/**
 * Read something from the API and keep it until the address changes. `refusal` is the API's own
 * reason when it declined, such as nothing being published yet; `reload` reads it again.
 */
export function useLoad<T>(path: string) {
  const [state, setState] = useState<{ path: string; data: T | null; refusal: ApiError | null }>({ path, data: null, refusal: null })
  const wanted = useRef(path)
  wanted.current = path

  const reload = useCallback(async () => {
    const next = await api<T>(path).then(
      (data) => ({ path, data, refusal: null }),
      (err: unknown) => ({ path, data: null, refusal: err instanceof ApiError ? err : new ApiError(0, 'error', 'Something went wrong. Please try again.') }),
    )
    // The owner may have moved on while this was being read.
    if (wanted.current === path) setState(next)
  }, [path])

  useEffect(() => {
    void reload()
  }, [reload])

  const current = state.path === path
  return { data: current ? state.data : null, refusal: current ? state.refusal : null, reload }
}
