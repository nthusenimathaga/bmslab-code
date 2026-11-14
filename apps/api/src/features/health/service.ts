import { lookup } from 'node:dns/promises'
import { connect, checkServerIdentity, type PeerCertificate } from 'node:tls'
import { number } from '@bms/shared/numbers'
import type { FastifyBaseLogger } from 'fastify'
import type { Edge } from '../edge/service'

/**
 * What the Health card knows about an app beyond the platform's own records: the certificate
 * the edge gives its address, and its uptime as the monitor outside the hosting provider saw it.
 */

/**
 * Caddy renews a certificate when a third of its life is left, whatever its length (90 days from
 * Let's Encrypt today, shorter later, 12 hours from the local authority). With under a sixth
 * left, renewing has been failing for a while.
 */
const FAILING_SHARE = 1 / 6
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

export type Certificate = { validFrom: Date; validTo: Date } | { problem: string }
export type Uptime = { percent: number; checks: number }

/** The certificate the edge gives for a host, read the way a browser would ask for it. */
export async function readCertificate(edgeHost: string, host: string, timeoutMs = 5000): Promise<Certificate> {
  const [edgeAddress] = await lookup(edgeHost, { all: true, family: 4 })
  if (!edgeAddress) throw new Error(`${edgeHost} has no address`)
  return new Promise((resolve) => {
    const socket = connect({ host: edgeAddress.address, port: 443, servername: host, rejectUnauthorized: false, timeout: timeoutMs })
    const done = (result: Certificate) => {
      socket.destroy()
      resolve(result)
    }
    socket.once('secureConnect', () => {
      const cert: PeerCertificate = socket.getPeerCertificate()
      if (!cert?.valid_to) return done({ problem: 'No certificate yet' })
      // Does it cover this name? The edge answers some names with a stand-in until it has one.
      if (checkServerIdentity(host, cert)) return done({ problem: 'No certificate for this address yet' })
      done({ validFrom: new Date(cert.valid_from), validTo: new Date(cert.valid_to) })
    })
    socket.once('timeout', () => done({ problem: 'The edge did not answer' }))
    socket.once('error', () => done({ problem: 'No certificate yet' }))
  })
}

export function createHealth(deps: { edge: Edge; edgeHost: string; uptimeUrl?: string; uptimeSecret?: string; log: FastifyBaseLogger }) {
  const { edge, log } = deps

  return {
    async certificate(host: string): Promise<Certificate> {
      try {
        return await readCertificate(deps.edgeHost, host)
      } catch (err) {
        log.warn({ err, host }, 'the certificate could not be read')
        return { problem: 'The edge did not answer' }
      }
    },

    /** The share of checks the app answered over the last 30 days, or null when not known. */
    async uptime(appId: string): Promise<Uptime | null> {
      if (!deps.uptimeUrl || !deps.uptimeSecret) return null
      try {
        const res = await fetch(`${deps.uptimeUrl}/uptime?target=${encodeURIComponent(appId)}&days=30`, {
          headers: { authorization: `Bearer ${deps.uptimeSecret}` },
          signal: AbortSignal.timeout(3000),
        })
        if (!res.ok) throw new Error(`the uptime monitor answered ${res.status}`)
        const body = (await res.json()) as { up: number; checks: number }
        return body.checks ? { percent: (body.up / body.checks) * 100, checks: body.checks } : null
      } catch (err) {
        log.warn({ err }, 'the uptime monitor could not be read')
        return null
      }
    },

    /** Every app the monitor should check: its main address, while it is Online. */
    async targets(): Promise<{ id: string; url: string }[]> {
      return (await edge.routes()).filter((r) => r.kind === 'app').map((r) => ({ id: r.appId, url: `https://${r.host}/` }))
    },
  }
}

export type Health = ReturnType<typeof createHealth>

/** The certificate line of the Health card. */
export function certificateLine(cert: Certificate, now = Date.now()): { text: string; ok: boolean } {
  if ('problem' in cert) return { text: cert.problem, ok: false }
  const left = cert.validTo.getTime() - now
  if (left <= 0) return { text: 'Expired', ok: false }
  if (left < (cert.validTo.getTime() - cert.validFrom.getTime()) * FAILING_SHARE) {
    const days = Math.floor(left / DAY)
    const hours = Math.max(1, Math.floor(left / HOUR))
    const ends = days >= 1 ? `${days} ${days === 1 ? 'day' : 'days'}` : `${hours} ${hours === 1 ? 'hour' : 'hours'}`
    return { text: `Ends in ${ends} and has not renewed`, ok: false }
  }
  return { text: 'Secure, renews by itself', ok: true }
}

/** The uptime line of the Health card. */
export function uptimeLine(uptime: Uptime | null): { text: string; ok: boolean | null } {
  if (!uptime) return { text: 'Not measured yet', ok: null }
  // 99.95 must not read as 100: only a perfect month says 100%.
  const percent = uptime.percent === 100 ? '100' : number(Math.floor(uptime.percent * 10) / 10, 1)
  return { text: `${percent}% over the last 30 days`, ok: uptime.percent >= 99 }
}
