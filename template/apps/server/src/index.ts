import { events, privacy } from '@bmslab/sdk'
import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { auth } from './auth'
import { db } from './db'

/** The app's API. The platform's runner registers this and serves the web app beside it. */
export default async function routes(app: FastifyInstance) {
  // The platform calls this before it sends visitors to a new version.
  app.get('/api/health', async () => {
    await db.execute(sql`select 1`)
    return { ok: true }
  })

  await app.register(auth.routes)
  // Where the platform tells the app what happened outside it: a confirmed payment, a reply to a text.
  await app.register(events.routes)
  // The privacy notice the owner wrote, and a person's requests about their own data.
  await app.register(privacy.routes(auth))
}
