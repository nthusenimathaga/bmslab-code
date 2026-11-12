import { notificationEvents } from '@bms/shared/studio'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member, signedIn, type Context } from '../../core/http'
import type { Audit } from '../audit/service'
import { emailLink, notifications, sessions, setNotification, signOutOthers, switchWorkspace, updateProfile, updateWorkspace } from './service'

/** What the studio's account page calls. */

export function accountRoutes(app: FastifyInstance, { db, config, mail }: Context, audit: Audit) {
  app.patch('/api/me', async (req) => {
    const { user } = signedIn(req)
    const body = z
      .object({ name: z.string().trim().min(1).max(80), phone: z.string().trim().max(30).nullable() })
      .parse(req.body)
    await updateProfile(db, user.id, body)
    return { ok: true }
  })

  // Workspace settings: the business's details. Only an owner changes them.
  app.patch('/api/workspace', async (req) => {
    const viewer = member(req, 'owner')
    const body = z
      .object({
        name: z.string().trim().min(1).max(120),
        businessType: z.string().trim().min(1).max(60),
        town: z.string().trim().min(1).max(80),
        phone: z.string().trim().min(1).max(30),
      })
      .parse(req.body)
    await updateWorkspace(db, viewer.workspace.id, body)
    await audit.client(req, 'Changed the business details')
    return { ok: true }
  })

  app.get('/api/me/sessions', async (req) => sessions(db, signedIn(req)))

  // "Sign out everywhere" keeps this browser signed in and ends every other session.
  app.post('/api/me/sessions/sign-out-others', async (req) => {
    await signOutOthers(db, signedIn(req))
    return { ok: true }
  })

  app.get('/api/me/notifications', async (req) => notifications(db, signedIn(req).user.id))

  app.put('/api/me/notifications', async (req) => {
    const { user } = signedIn(req)
    const body = z
      .object({ event: z.enum(notificationEvents.map((e) => e.event)), email: z.boolean(), sms: z.boolean() })
      .parse(req.body)
    await setNotification(db, user.id, body)
    return { ok: true }
  })

  // Look at another workspace the person belongs to.
  app.post('/api/me/workspace', async (req) => {
    const viewer = signedIn(req)
    const { workspaceId } = z.object({ workspaceId: z.uuid() }).parse(req.body)
    await switchWorkspace(db, viewer, workspaceId)
    return { ok: true }
  })

  // From the phone notice: a link to open on a computer.
  app.post('/api/me/email-link', async (req) => {
    await emailLink({ config, mail }, signedIn(req).user.email)
    return { ok: true }
  })
}
