import { randomInt } from 'node:crypto'
import Fastify, { type FastifyInstance } from 'fastify'
import { gateway } from './gateway'

/**
 * Helpers for an app's own tests. Tests run against a real, empty database and a stand-in
 * gateway that sends nothing and remembers everything.
 */

export type SentMessage = { channel: 'email' | 'sms'; to: string; subject?: string; text: string }

/** Every message the app has sent during this test run, oldest first. */
export async function sentMessages(): Promise<SentMessage[]> {
  const res = await gateway('GET', '/_test/messages')
  if (!res.ok) throw new Error('sentMessages only works in tests, against the stand-in gateway')
  return ((await res.json()) as { messages: SentMessage[] }).messages
}

export type TestResponse<T = unknown> = { status: number; body: T }

/**
 * Start the app's routes in memory and call them like a browser would.
 * Each test app keeps its own cookies and calls from its own address, so two of them act as
 * two different people, and sign-in's rate limits count them apart.
 */
export async function testApp(routes: (app: FastifyInstance) => Promise<void>) {
  const app = Fastify()
  await app.register(routes)
  await app.ready()
  let cookie = ''
  const remoteAddress = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`

  async function request<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: object) {
    const res = await app.inject({ method, url, payload: body, headers: cookie ? { cookie } : {}, remoteAddress })
    const set = res.headers['set-cookie']
    if (set) cookie = (Array.isArray(set) ? set[0]! : set).split(';')[0]!
    // Most answers are JSON; an empty or plain-text answer is passed through as it is.
    const parsed = ((): unknown => {
      try {
        return res.body ? JSON.parse(res.body) : null
      } catch {
        return res.body
      }
    })()
    return { status: res.statusCode, body: parsed as T } satisfies TestResponse<T>
  }

  return {
    get: <T = unknown>(url: string) => request<T>('GET', url),
    post: <T = unknown>(url: string, body?: object) => request<T>('POST', url, body),
    put: <T = unknown>(url: string, body?: object) => request<T>('PUT', url, body),
    patch: <T = unknown>(url: string, body?: object) => request<T>('PATCH', url, body),
    delete: <T = unknown>(url: string) => request<T>('DELETE', url),
    close: () => app.close(),
  }
}
