import { authUsers } from '@app/schema'
import { HttpError, events, privacy } from '@bmslab/sdk'
import { eq, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { auth } from './auth'
import { bookingRoutes, ownerRoutes } from './bookings'
import { db } from './db'
import { seed } from './seed'

/** The salon's API. The platform's runner registers this and serves the web app beside it. */
export default async function routes(app: FastifyInstance) {
  await seed()

  // The platform calls this before it sends visitors to a new version.
  app.get('/api/health', async () => {
    await db.execute(sql`select 1`)
    return { ok: true }
  })

  await app.register(auth.routes)
  // Where the platform tells the app about confirmed payments.
  await app.register(events.routes)
  // The privacy notice the owner wrote, and a customer's requests about their own data.
  await app.register(privacy.routes(auth))
  await app.register(bookingRoutes)
  await app.register(ownerRoutes)

  // A customer adds their name the first time they sign in.
  app.patch('/api/me', async (req) => {
    const user = await auth.requireUser(req)
    const body = z.object({ name: z.string().trim().min(1).max(120) }).safeParse(req.body)
    if (!body.success) throw new HttpError(400, 'invalid_input', 'Enter your name.')
    await db.update(authUsers).set({ name: body.data.name }).where(eq(authUsers.id, user.id))
    return { user: { ...user, name: body.data.name } }
  })
}
