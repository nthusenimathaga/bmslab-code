import { timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Health } from './service'

/**
 * What the uptime monitor outside the hosting provider asks: which addresses to check. It has
 * no session, so it gives the secret the two share. Without that secret the route is not there.
 */
export function healthRoutes(app: FastifyInstance, health: Health, secret: string | undefined) {
  app.get('/api/hooks/uptime/targets', { logLevel: 'warn' }, async (req, reply) => {
    const given = Buffer.from(req.headers.authorization ?? '')
    const wanted = Buffer.from(`Bearer ${secret ?? ''}`)
    if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
      return reply.code(404).send({ code: 'not_found', message: 'There is nothing here.' })
    }
    return { apps: await health.targets() }
  })
}
