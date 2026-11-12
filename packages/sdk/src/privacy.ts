import type { FastifyInstance } from 'fastify'
import type { Auth } from './auth'
import { HttpError } from './errors'
import { gateway } from './gateway'

/**
 * Privacy, as POPIA asks of every app. The owner writes the app's privacy notice on their
 * dashboard; the app shows it, and lets a signed-in person ask for a copy of what the app
 * holds about them, or for it to be deleted. The request goes to the owner, who decides it
 * on their dashboard; the platform then carries it out.
 *
 * Register the routes once, beside the app's others: `await app.register(privacy.routes(auth))`.
 * The kit's PrivacyNotice page shows what they answer.
 */
export const privacy = {
  /** The notice the owner saved, or null while they have not. */
  async notice(): Promise<{ business: string; notice: string | null }> {
    return (await (await gateway('GET', '/v1/privacy')).json()) as { business: string; notice: string | null }
  },

  routes: (auth: Auth) =>
    async function privacyRoutes(app: FastifyInstance) {
      app.get('/api/privacy', async (req) => ({ ...(await privacy.notice()), signedIn: Boolean(await auth.getUser(req)) }))

      app.post('/api/privacy/requests', async (req) => {
        const user = await auth.requireUser(req)
        const kind = (req.body as { kind?: unknown } | null)?.kind
        if (kind !== 'copy' && kind !== 'delete') throw new HttpError(400, 'invalid_input', 'Choose a copy of your data or its deletion.')
        const contact = user.phone ?? user.email
        if (!contact) throw new HttpError(409, 'no_contact', 'Your account has no phone number or email address to answer you at.')
        await gateway('POST', '/v1/privacy/requests', { json: { kind, personId: user.id, name: user.name, contact } })
        return { ok: true }
      })
    },
}
