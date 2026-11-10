import { setting } from './env'

/** The gateway refused or failed a request. */
export class GatewayError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'GatewayError'
  }
}

type Body = { json: unknown } | { raw: Uint8Array | string; contentType: string }

/**
 * Call the capability gateway. The app-scoped token is the only credential the app holds
 * for the outside world; provider keys stay on the platform.
 */
export async function gateway(method: string, path: string, body?: Body): Promise<Response> {
  const headers: Record<string, string> = { authorization: `Bearer ${setting('GATEWAY_TOKEN')}` }
  let payload: string | Uint8Array | undefined
  if (body && 'json' in body) {
    headers['content-type'] = 'application/json'
    payload = JSON.stringify(body.json)
  } else if (body) {
    headers['content-type'] = body.contentType
    payload = body.raw
  }

  const res = await fetch(`${setting('GATEWAY_URL')}${path}`, {
    method,
    headers,
    body: payload as RequestInit['body'],
  })
  if (res.ok || (method === 'GET' && res.status === 404)) return res

  const problem = (await res.json().catch(() => ({}))) as { code?: string; message?: string }
  throw new GatewayError(res.status, problem.code ?? 'gateway_error', problem.message ?? `Gateway answered ${res.status}`)
}
