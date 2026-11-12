import { schema, type Db } from '@bms/db'
import { HELP_ACCESS_DAYS, helpTopics, type Help, type HelpRequest, type HelpTopic } from '@bms/shared/account'
import type { AdminHelpRequest } from '@bms/shared/admin'
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import { refuse, type Member } from '../../core/http'
import type { Mailer } from '../../core/mail'

/**
 * Help: an owner writes to the BMS Lab team and the team answers. A request and its replies
 * are kept together and shown on the Help page; each reply also goes out by email. A request
 * can carry what it is about (an app, a failed build, a domain), so nobody has to explain twice.
 */

const DAY = 24 * 60 * 60 * 1000
const topicLabel = (topic: string) => helpTopics.find((t) => t.id === topic)?.label ?? topic

export function createHelpService(deps: { db: Db; mail: Mailer; studioUrl: string; supportEmail: string; log: FastifyBaseLogger }) {
  const { db, mail, log } = deps

  async function requests(where: ReturnType<typeof eq> | undefined): Promise<(HelpRequest & { workspaceId: string; accessUntil: Date | null; appId: string | null })[]> {
    const rows = await db
      .select({ ticket: schema.tickets, app: schema.apps.name })
      .from(schema.tickets)
      .leftJoin(schema.apps, eq(schema.apps.id, schema.tickets.appId))
      .where(where)
      .orderBy(desc(schema.tickets.updatedAt))
      .limit(100)
    if (!rows.length) return []
    const messages = await db
      .select()
      .from(schema.ticketMessages)
      .where(inArray(schema.ticketMessages.ticketId, rows.map((r) => r.ticket.id)))
      .orderBy(asc(schema.ticketMessages.createdAt))
    return rows.map(({ ticket, app }) => ({
      id: ticket.id,
      topic: ticket.topic,
      app,
      status: ticket.status,
      at: ticket.createdAt.toISOString(),
      messages: messages.filter((m) => m.ticketId === ticket.id).map((m) => ({ from: m.from, name: m.name, text: m.text, at: m.createdAt.toISOString() })),
      workspaceId: ticket.workspaceId,
      accessUntil: ticket.accessUntil,
      appId: ticket.appId,
    }))
  }

  /** A request as its owner sees it, without what only the team needs. */
  const publicView = (r: Awaited<ReturnType<typeof requests>>[number]): HelpRequest => ({ id: r.id, topic: r.topic, app: r.app, status: r.status, at: r.at, messages: r.messages })

  return {
    async list(viewer: Member): Promise<Help> {
      const apps = await db
        .select({ id: schema.apps.id, name: schema.apps.name })
        .from(schema.apps)
        .where(and(eq(schema.apps.workspaceId, viewer.workspace.id), isNull(schema.apps.deletedAt)))
        .orderBy(asc(schema.apps.name))
      return { apps, requests: (await requests(eq(schema.tickets.workspaceId, viewer.workspace.id))).map(publicView) }
    },

    /** A new request. What it is about is checked to belong to the workspace. */
    async create(viewer: Member, input: { topic: HelpTopic; appId?: string; runId?: string; domain?: string; message: string; access: boolean }): Promise<HelpRequest> {
      const [app] = input.appId ? await db.select({ id: schema.apps.id, name: schema.apps.name }).from(schema.apps).where(and(eq(schema.apps.id, input.appId), eq(schema.apps.workspaceId, viewer.workspace.id))).limit(1) : []
      if (input.appId && !app) throw refuse(404, 'not_found', 'We can’t find that app.')
      const [run] = input.runId && app ? await db.select({ id: schema.runs.id }).from(schema.runs).where(and(eq(schema.runs.id, input.runId), eq(schema.runs.appId, app.id))).limit(1) : []
      const [ticket] = await db
        .insert(schema.tickets)
        .values({
          workspaceId: viewer.workspace.id,
          userId: viewer.user.id,
          topic: input.topic,
          appId: app?.id,
          runId: run?.id,
          domain: input.domain,
          accessUntil: input.access && app ? new Date(Date.now() + HELP_ACCESS_DAYS * DAY) : null,
        })
        .returning()
      const name = viewer.user.name ?? viewer.user.email
      await db.insert(schema.ticketMessages).values({ ticketId: ticket!.id, from: 'owner', name, text: input.message })
      const about = [app && `App: ${app.name}`, run && `Build: ${run.id}`, input.domain && `Domain: ${input.domain}`, ticket!.accessUntil && 'The team may open the app in Test for 7 days.'].filter(Boolean).join('\n')
      await mail
        .send({ to: deps.supportEmail, subject: `Help · ${topicLabel(input.topic)} · ${viewer.workspace.name}`, text: `${name} <${viewer.user.email}> wrote:\n\n${input.message}\n\n${about}\n\nRequest ${ticket!.id}` })
        .catch((err: unknown) => log.error(err))
      return publicView((await requests(eq(schema.tickets.id, ticket!.id)))[0]!)
    },

    /** The owner adds to a request, which puts it back with the team. */
    async reply(viewer: Member, ticketId: string, text: string): Promise<HelpRequest> {
      const [ticket] = await db.select().from(schema.tickets).where(and(eq(schema.tickets.id, ticketId), eq(schema.tickets.workspaceId, viewer.workspace.id))).limit(1)
      if (!ticket) throw refuse(404, 'not_found', 'We can’t find that request.')
      await db.insert(schema.ticketMessages).values({ ticketId, from: 'owner', name: viewer.user.name ?? viewer.user.email, text })
      // A request the team opened is, from the first reply, the request of the owner who answered.
      await db.update(schema.tickets).set({ status: 'open', updatedAt: new Date(), userId: ticket.userId ?? viewer.user.id }).where(eq(schema.tickets.id, ticketId))
      return publicView((await requests(eq(schema.tickets.id, ticketId)))[0]!)
    },

    // -------------------------------------------------------------------------------------
    // The team, from the admin console.

    /** Every request for the console's Help page: the ones waiting for the team first. */
    async forTeam(): Promise<AdminHelpRequest[]> {
      const all = await requests(undefined)
      const names = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces)
      const order = { open: 0, answered: 1, closed: 2 }
      return all
        .sort((a, b) => order[a.status] - order[b.status])
        .map((r) => ({ ...publicView(r), workspace: names.find((w) => w.id === r.workspaceId)?.name ?? '', canOpenTest: Boolean(r.appId && r.accessUntil && r.accessUntil > new Date()) }))
    },

    /**
     * The team writes to a workspace first: a message to its owners, or a request for proof.
     * It is a help request like any other, so the owner's reply comes back to the team.
     */
    async write(workspaceId: string, from: string, message: { topic: HelpTopic; appId?: string | null; text: string }) {
      const [ticket] = await db.insert(schema.tickets).values({ workspaceId, topic: message.topic, appId: message.appId, status: 'answered' }).returning()
      await db.insert(schema.ticketMessages).values({ ticketId: ticket!.id, from: 'team', name: `${from} · BMS Lab`, text: message.text })
      const owners = await db
        .select({ email: schema.users.email })
        .from(schema.memberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
        .where(and(eq(schema.memberships.workspaceId, workspaceId), eq(schema.memberships.role, 'owner')))
      for (const owner of owners) {
        await mail
          .send({ to: owner.email, subject: 'A message from BMS Lab', text: `${from} from BMS Lab wrote:\n\n${message.text}\n\nReply on your Help page:\n${deps.studioUrl}/help` })
          .catch((err: unknown) => log.error(err))
      }
      return ticket!.id
    },

    /** Requests waiting for the team, newest activity first. */
    waiting: () => requests(eq(schema.tickets.status, 'open')),

    /** One request, with what the team needs to act on it. */
    async find(ticketId: string) {
      const [request] = await requests(eq(schema.tickets.id, ticketId))
      return request ?? null
    },

    /** The team answers. The answer shows on the Help page and is emailed to whoever asked. */
    async answer(ticketId: string, name: string, text: string, close = false) {
      const [ticket] = await db.select().from(schema.tickets).where(eq(schema.tickets.id, ticketId)).limit(1)
      if (!ticket) throw new Error(`There is no help request ${ticketId}`)
      await db.insert(schema.ticketMessages).values({ ticketId, from: 'team', name: `${name} · BMS Lab`, text })
      await db.update(schema.tickets).set({ status: close ? 'closed' : 'answered', updatedAt: new Date() }).where(eq(schema.tickets.id, ticketId))
      const [asker] = ticket.userId ? await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, ticket.userId)).limit(1) : []
      if (asker) {
        await mail.send({ to: asker.email, subject: `BMS Lab replied · ${topicLabel(ticket.topic)}`, text: `${name} from BMS Lab wrote:\n\n${text}\n\nReply on your Help page:\n${deps.studioUrl}/help` })
      }
    },
  }
}

export type HelpService = ReturnType<typeof createHelpService>
