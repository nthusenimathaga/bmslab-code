import { gateway } from './gateway'

export type ConnectorRequest = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  headers?: Record<string, string>
  /** Text, or anything that can be written as JSON. */
  body?: string | object
}

/**
 * An outside API the app calls. The app cannot reach the internet by itself: each call goes
 * through the platform, and only to a host the connector lists in manifest.json.
 *
 * A key the owner supplied never reaches the app. Write its name in double braces where it
 * belongs (in the address, a header or the body) and the platform puts the value in:
 *
 *   const maps = connector('maps')
 *   const res = await maps.fetch('https://maps.example.com/geocode?q=Soweto&key={{MAPS_KEY}}')
 */
export function connector(name: string) {
  return {
    async fetch(url: string, request: ConnectorRequest = {}): Promise<Response> {
      const json = typeof request.body === 'object'
      const res = await gateway('POST', '/v1/egress', {
        json: {
          connector: name,
          url,
          method: request.method ?? (request.body === undefined ? 'GET' : 'POST'),
          headers: { ...(json && { 'content-type': 'application/json' }), ...request.headers },
          body: json ? JSON.stringify(request.body) : request.body,
        },
      })
      const answer = (await res.json()) as { status: number; headers: Record<string, string>; body: string }
      // 204 and 304 carry no body, and Response refuses one.
      const empty = answer.status === 204 || answer.status === 304
      return new Response(empty ? null : Buffer.from(answer.body, 'base64'), { status: answer.status, headers: answer.headers })
    },
  }
}

/** The owner's browser keys, such as a map key. They are public by design: hand them to the app's pages. */
export async function publicKeys(): Promise<Record<string, string>> {
  const res = await gateway('GET', '/v1/keys/public')
  return res.ok ? ((await res.json()) as { keys: Record<string, string> }).keys : {}
}
