import { TERMS_VERSION } from '@bms/shared/studio'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { clientIp, member, setSession, signedIn, type Context } from '../../core/http'
import type { Audit } from '../audit/service'
import { MAX_ATTACHMENT_BYTES, attachmentTypes } from '../briefs/service'
import { describeViewer, endSession, finishSetup, joinWaitlist, startSignIn, verifyCode } from './service'

/** What the studio's sign-in and first-setup pages call, and who the person is on every page. */

const email = z.string().trim().toLowerCase().pipe(z.email())

export function authRoutes(app: FastifyInstance, { db, mail, config }: Context, audit: Audit) {
  // Step one: ask for a code. A new person must hold an invite.
  app.post('/api/auth/start', async (req) => {
    const body = z.object({ email, inviteCode: z.string().trim().max(40).optional() }).parse(req.body)
    await startSignIn(db, mail, body.email, body.inviteCode || undefined)
    return { ok: true }
  })

  // Step two: the code. This is where a new account, its workspace or its team place are made.
  app.post('/api/auth/verify', async (req, reply) => {
    const body = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, 'Enter the six digits from the email') }).parse(req.body)
    const token = await verifyCode(db, body.email, body.code, { userAgent: req.headers['user-agent'] ?? '', ip: clientIp(req) })
    setSession(reply, token)
    return { ok: true }
  })

  // A demo request from the website: an email address, and perhaps the app wanted and a file
  // that shows it (a photo of a form, a price list). The file goes to the team by email only.
  app.post('/api/auth/waitlist', { bodyLimit: Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 64 * 1024 }, async (req) => {
    const body = z
      .object({
        email,
        prompt: z.string().trim().max(2000).optional(),
        file: z
          .object({
            name: z.string().trim().min(1).max(200),
            type: z.enum(attachmentTypes),
            data: z.base64().max(Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3), 'Attach a file up to 10 MB.'),
          })
          .optional(),
      })
      .parse(req.body)
    await joinWaitlist(db, mail, config.ALERT_EMAIL, body.email, body.prompt || undefined, body.file)
    return { ok: true }
  })

  app.post('/api/auth/signout', async (req, reply) => {
    if (req.viewer) await endSession(db, req.viewer.sessionId)
    setSession(reply, null)
    return { ok: true }
  })

  app.get('/api/me', async (req) => describeViewer(db, signedIn(req)))

  // First setup: the owner's business details, and everyone's agreement to the terms.
  app.post('/api/onboarding', async (req) => {
    const viewer = signedIn(req)
    const state = await describeViewer(db, viewer)
    const body = z
      .object({
        businessName: z.string().trim().min(1).max(120).optional(),
        businessType: z.string().trim().min(1).max(60).optional(),
        town: z.string().trim().min(1).max(80).optional(),
        phone: z.string().trim().max(30).optional(),
        acceptTerms: z.literal(true, 'Tick the box to agree to the terms'),
      })
      .parse(req.body)
    const workspaceId = state.needs.business ? member(req, 'owner').workspace.id : null
    await finishSetup(db, { ...body, userId: viewer.user.id, workspaceId, ip: clientIp(req) })
    await audit.client(req, `Accepted the terms, acceptable use policy and operator agreement (version ${TERMS_VERSION})`)
    return { ok: true }
  })
}
