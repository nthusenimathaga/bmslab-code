import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import type { Db } from '@bms/db'
import { CONNECTOR_CALLS_PER_MINUTE } from '@bms/shared/limits'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { GatewayConfig } from './config'
import { readSecret } from './tenant'

/**
 * The egress proxy: the one way an app calls an outside API. An app's pod cannot reach the
 * internet; it asks here, with its own token, so this is never an open proxy.
 *
 * A call goes only to a host one of the app's connectors declares in its manifest, over HTTPS.
 * Where the app writes {{MAPS_KEY}} in the address, a header or the body, the owner's key of
 * that name is put in on this side, so app code never holds it. Each connector may make a set
 * number of calls a minute.
 */

const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 20_000

const egressBody = z.object({
  connector: z.string().min(1).max(60),
  url: z.url({ protocol: /^https$/ }),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
  headers: z.record(z.string().max(100), z.string().max(8000)).default({}),
  body: z.string().max(MAX_BYTES).optional(),
})

/** Addresses that are inside the cluster or the machine, which no connector may reach. */
export function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 6) {
    const a = address.toLowerCase()
    if (a.startsWith('::ffff:')) return isPrivateAddress(a.slice(7))
    return a === '::1' || a === '::' || a.startsWith('fc') || a.startsWith('fd') || a.startsWith('fe8') || a.startsWith('fe9') || a.startsWith('fea') || a.startsWith('feb')
  }
  const [a, b] = address.split('.').map(Number) as [number, number]
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224
}

/** Put the owner's keys in where the app left {{NAME}}. Gives the names that have no value yet. */
export function fillKeys(text: string, values: Record<string, string | null>): { text: string; missing: string[] } {
  const missing = new Set<string>()
  const filled = text.replace(/\{\{([A-Z][A-Z0-9_]*)\}\}/g, (whole, name: string) => {
    const value = values[name]
    if (value === undefined) return whole
    if (value === null) {
      missing.add(name)
      return whole
    }
    return value
  })
  return { text: filled, missing: [...missing] }
}

// Headers that describe the connection to the gateway, not the call the app wants made.
const dropped = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'authorization-bms'])

export function egressRoutes(app: FastifyInstance, db: Db, config: GatewayConfig) {
  const calls = new Map<string, number[]>()

  app.post('/v1/egress', async (req, reply) => {
    const { tenant } = req
    const refuse = (status: number, code: string, message: string) => reply.code(status).send({ code, message })
    const parsed = egressBody.safeParse(req.body)
    if (!parsed.success) return refuse(400, 'invalid_call', parsed.error.issues[0]!.message)
    const call = parsed.data
    if (tenant.stopped) return refuse(403, 'stopped', tenant.stopped)

    const connector = tenant.manifest?.connectors.find((c) => c.name === call.connector)
    if (!connector) return refuse(403, 'no_connector', `This app has no connector called “${call.connector}”.`)
    const url = new URL(call.url)
    if (!connector.hosts.includes(url.hostname) || url.port || url.username) {
      return refuse(403, 'host_not_allowed', `The connector “${connector.name}” does not list ${url.hostname}. Only the hosts in the manifest can be called.`)
    }

    const key = `${tenant.appId}:${tenant.env}:${connector.name}`
    const recent = (calls.get(key) ?? []).filter((at) => at > Date.now() - 60_000)
    if (recent.length >= CONNECTOR_CALLS_PER_MINUTE) return refuse(429, 'too_many_calls', `“${connector.name}” may be called ${CONNECTOR_CALLS_PER_MINUTE} times a minute. Try again shortly.`)
    calls.set(key, [...recent, Date.now()])

    // The owner's server keys for this environment. Browser keys are public and are not put in here.
    const values: Record<string, string | null> = {}
    for (const slot of tenant.manifest?.keySlots ?? []) if (slot.kind === 'server') values[slot.name] = await readSecret(db, config, tenant, `slot:${slot.name}`)
    const missing: string[] = []
    const fill = (text: string) => {
      const filled = fillKeys(text, values)
      missing.push(...filled.missing)
      return filled.text
    }
    const target = new URL(fill(call.url))
    const headers = Object.fromEntries(
      Object.entries(call.headers)
        .filter(([name]) => !dropped.has(name.toLowerCase()))
        .map(([name, value]) => [name, fill(value)]),
    )
    const body = call.body === undefined ? undefined : fill(call.body)
    if (missing.length) return refuse(409, 'key_missing', `No value has been added yet for ${[...new Set(missing)].join(', ')}. Add it on the dashboard’s Connections page.`)
    // A key must not move the call to another host.
    if (target.hostname !== url.hostname) return refuse(403, 'host_not_allowed', 'A key cannot change which host is called.')

    const addresses = await lookup(target.hostname, { all: true }).catch(() => [])
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) return refuse(403, 'host_not_allowed', `${target.hostname} cannot be called from an app.`)

    try {
      // Redirects are not followed: one could lead to a host the manifest does not list.
      const res = await fetch(target, { method: call.method, headers, body: call.method === 'GET' ? undefined : body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length > MAX_BYTES) return refuse(502, 'too_large', 'The answer was larger than 5 MB.')
      return { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', ...(res.headers.get('location') && { location: res.headers.get('location')! }) }, body: bytes.toString('base64') }
    } catch (err) {
      req.log.warn(`egress to ${target.hostname} failed: ${(err as Error).message}`)
      return refuse(502, 'call_failed', `${target.hostname} did not answer.`)
    }
  })

  // Browser keys are public by design: the app's server hands them to its pages.
  app.get('/v1/keys/public', async (req) => {
    const keys: Record<string, string> = {}
    for (const slot of req.tenant.manifest?.keySlots ?? []) {
      if (slot.kind !== 'browser') continue
      const value = await readSecret(db, config, req.tenant, `slot:${slot.name}`)
      if (value) keys[slot.name] = value
    }
    return { keys }
  })
}
