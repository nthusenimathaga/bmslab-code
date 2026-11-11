import type { FastifyInstance } from 'fastify'
import { member, type Context } from '../../core/http'
import { ledger } from './service'

/** The credit ledger, for the account page. */

export function creditRoutes(app: FastifyInstance, { db }: Context) {
  app.get('/api/credits', async (req) => ledger(db, member(req).workspace.id))
}
