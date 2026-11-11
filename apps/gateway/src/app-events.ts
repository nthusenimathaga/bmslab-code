import { createHmac } from 'node:crypto'
import type { FastifyBaseLogger } from 'fastify'
import type { GatewayConfig } from './config'
import type { Tenant } from './tenant'

/**
 * What the gateway tells an app: a payment its provider confirmed, a reply to one of its texts.
 * The event is posted to the app's own pod and signed with the hash of the app's token, which
 * the app can work out and nobody else holds, so the app knows it came from here.
 */

export type AppEvent =
  | { type: 'payment'; id: string; reference: string; amountCents: number; status: 'paid' | 'cancelled' | 'failed'; payer: string | null }
  | { type: 'sms.reply'; from: string; text: string }

export function createAppEvents(config: Pick<GatewayConfig, 'SABLIER_URL' | 'APP_SLEEP_AFTER'>, log: FastifyBaseLogger) {
  return {
    /** Post an event to the app. True when the app took it. */
    async tell(tenant: Pick<Tenant, 'appId' | 'env' | 'tokenHash'>, event: AppEvent): Promise<boolean> {
      const body = JSON.stringify({ ...event, at: new Date().toISOString() })
      const signature = createHmac('sha256', tenant.tokenHash).update(body).digest('hex')
      try {
        if (tenant.env === 'live') {
          // A Live pod sleeps when nobody calls it. Sablier wakes it and answers once it is up.
          const wake = new URL('/api/strategies/blocking', config.SABLIER_URL)
          wake.searchParams.set('group', `app-${tenant.appId}`)
          wake.searchParams.set('session_duration', config.APP_SLEEP_AFTER)
          wake.searchParams.set('timeout', '60s')
          await fetch(wake, { signal: AbortSignal.timeout(70_000) })
        }
        const res = await fetch(`http://${tenant.env}.app-${tenant.appId}.svc.cluster.local:8080/api/_platform/events`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-bms-signature': signature },
          body,
          signal: AbortSignal.timeout(15_000),
        })
        if (!res.ok) log.warn(`app ${tenant.appId} (${tenant.env}) answered ${res.status} to a ${event.type} event`)
        return res.ok
      } catch (err) {
        log.warn(`app ${tenant.appId} (${tenant.env}) could not be told about a ${event.type} event: ${(err as Error).message}`)
        return false
      }
    },
  }
}

export type AppEvents = ReturnType<typeof createAppEvents>
