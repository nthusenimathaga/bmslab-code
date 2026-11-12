import { createReadStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import type { DataRequest } from '@bms/shared/dashboard'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import pg from 'pg'
import { refuse, type Member } from '../../core/http'
import type { Notifier } from '../../core/notify'
import { zipWriter } from '../../core/zip'
import type { AppService } from '../apps/service'
import { findApp } from '../briefs/service'
import { draftNotice } from './notice'

/**
 * Privacy, as POPIA asks of every app: the notice the app shows its users, and what happens
 * when one of them asks for a copy of their data or for it to be deleted.
 *
 * A request comes from someone signed in to the app, so the app says who they are. It waits
 * for the app's owner. On approval the platform finds that person's row in the app's sign-in
 * table and every row that points at it, and either writes them to a zip for the owner to
 * pass on, or deletes them.
 */

const { escapeIdentifier } = pg
type App = typeof schema.apps.$inferSelect
type RequestRow = typeof schema.dataRequests.$inferSelect

const copyKey = (appId: string, id: string) => `privacy/${appId}/${id}.zip`

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

async function connected<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    return await work(client)
  } finally {
    await client.end()
  }
}

/** Every table with a column that points at a person in the app's sign-in table. Sign-in's own tables go with the person. */
async function tablesAbout(client: pg.Client): Promise<{ table: string; column: string }[]> {
  const found = await client.query<{ table: string; column: string }>(
    `select t.relname as table, a.attname as column
     from pg_constraint c
     join pg_class t on t.oid = c.conrelid
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.auth_users'::regclass and array_length(c.conkey, 1) = 1
       and t.relname not like 'auth\\_%'
     order by 1, 2`,
  )
  return found.rows
}

export function createPrivacy(deps: { db: Db; apps: AppService; notify: Notifier; storage: S3Client; bucket: string; log: FastifyBaseLogger }) {
  const { db, apps, notify, log } = deps

  const view = (r: RequestRow): DataRequest => ({
    id: r.id,
    env: r.env,
    kind: r.kind,
    name: r.name,
    contact: r.contact,
    status: r.status,
    detail: r.detail,
    at: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
  })

  /** Write everything the app holds about one person to a zip in storage. */
  async function writeCopy(request: RequestRow) {
    const dir = await mkdtemp(join(tmpdir(), 'privacy-'))
    try {
      const path = join(dir, 'copy.zip')
      const zip = zipWriter(path)
      await connected(await apps.databaseUrl(request.appId, request.env, true), async (client) => {
        const add = async (name: string, table: string, column: string) => {
          const rows = await client.query<Record<string, unknown>>(`select * from ${escapeIdentifier(table)} where ${escapeIdentifier(column)} = $1`, [request.personId])
          if (!rows.rows.length) return
          const header = rows.fields.map((f) => f.name)
          await zip.add(`${name}.csv`, [header, ...rows.rows.map((row) => header.map((h) => row[h]))].map((line) => line.map(csvCell).join(',')).join('\n') + '\n')
        }
        await add('account', 'auth_users', 'id')
        for (const { table, column } of await tablesAbout(client)) await add(`${table}-${column}`, table, column)
      })
      const bytes = await zip.close()
      await deps.storage.send(new PutObjectCommand({ Bucket: deps.bucket, Key: copyKey(request.appId, request.id), Body: createReadStream(path), ContentLength: bytes, ContentType: 'application/zip' }))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  /**
   * Delete everything the app holds about one person, all or nothing. What the platform itself
   * keeps for the app about them goes too: the messages it sent them and their consent to
   * marketing. A record that they opted out is kept, so that they are not written to again.
   */
  async function erase(request: RequestRow) {
    await connected(apps.eraseDatabaseUrl(request.appId, request.env), async (client) => {
      await client.query('begin')
      try {
        for (const { table, column } of await tablesAbout(client)) {
          await client.query(`delete from ${escapeIdentifier(table)} where ${escapeIdentifier(column)} = $1`, [request.personId])
        }
        await client.query('delete from auth_users where id = $1', [request.personId])
        await client.query('commit')
      } catch (err) {
        await client.query('rollback')
        throw err
      }
    })
    const theirs = (table: typeof schema.messageLog | typeof schema.consents, column: typeof schema.messageLog.recipient | typeof schema.consents.contact) => and(eq(table.appId, request.appId), eq(column, request.contact))
    await db.delete(schema.messageLog).where(and(theirs(schema.messageLog, schema.messageLog.recipient), eq(schema.messageLog.env, request.env)))
    await db.delete(schema.consents).where(theirs(schema.consents, schema.consents.contact))
  }

  async function findRequest(app: App, id: string) {
    const [request] = await db.select().from(schema.dataRequests).where(and(eq(schema.dataRequests.id, id), eq(schema.dataRequests.appId, app.id))).limit(1)
    if (!request) throw refuse(404, 'not_found', 'We can’t find that request.')
    return request
  }

  return {
    /** The notice as the owner sees it in Settings: their saved one, or a first draft to read and save. */
    async notice(app: App, workspace: { name: string; town: string | null; phone: string | null }) {
      if (app.privacyNotice && app.privacyNoticeAt) return { notice: app.privacyNotice, saved: true }
      const manifest = app.slug ? ((await apps.running(app.id, 'test'))?.manifest ?? null) : null
      return { notice: draftNotice({ business: app.businessName ?? workspace.name, town: workspace.town, phone: workspace.phone, manifest }), saved: false }
    },

    async saveNotice(viewer: Member, appId: string, notice: string) {
      const app = await findApp(db, viewer, appId)
      await db.update(schema.apps).set({ privacyNotice: notice, privacyNoticeAt: new Date(), updatedAt: new Date() }).where(eq(schema.apps.id, app.id))
      return app
    },

    async requests(appId: string): Promise<DataRequest[]> {
      const rows = await db.select().from(schema.dataRequests).where(eq(schema.dataRequests.appId, appId)).orderBy(desc(schema.dataRequests.createdAt)).limit(100)
      return rows.map(view)
    },

    /** The owner approves or declines. An approved request is carried out before this returns. */
    async decide(viewer: Member, appId: string, id: string, approve: boolean) {
      const app = await findApp(db, viewer, appId)
      const request = await findRequest(app, id)
      const [mine] = await db
        .update(schema.dataRequests)
        .set({ status: approve ? 'done' : 'declined', decidedAt: new Date(), decidedBy: viewer.user.id })
        .where(and(eq(schema.dataRequests.id, request.id), eq(schema.dataRequests.status, 'open')))
        .returning()
      if (!mine) throw refuse(409, 'decided', 'That request has already been decided.')
      if (!approve) return { app, request: mine }
      try {
        await (mine.kind === 'copy' ? writeCopy(mine) : erase(mine))
      } catch (err) {
        log.error({ err }, `data request ${mine.id} failed`)
        // 23503: rows elsewhere still point at this person's rows, so Postgres kept them all.
        const detail =
          (err as { code?: string }).code === '23503'
            ? 'Other records in the app still depend on this person’s records, so nothing was deleted. Ask the builder to let a person’s records be deleted, then approve again.'
            : 'Something went wrong on our side and nothing was changed. Try again, or write to us from the Help page.'
        await db.update(schema.dataRequests).set({ status: 'failed', detail }).where(eq(schema.dataRequests.id, mine.id))
        throw refuse(409, 'failed', detail)
      }
      return { app, request: mine }
    },

    /** A request that failed can be approved again once what stopped it is fixed. */
    async reopen(viewer: Member, appId: string, id: string) {
      const app = await findApp(db, viewer, appId)
      const request = await findRequest(app, id)
      await db.update(schema.dataRequests).set({ status: 'open', detail: null, decidedAt: null }).where(and(eq(schema.dataRequests.id, request.id), eq(schema.dataRequests.status, 'failed')))
    },

    /** The zip written for an approved request for a copy. */
    async copyFile(viewer: Member, appId: string, id: string) {
      const app = await findApp(db, viewer, appId)
      const request = await findRequest(app, id)
      if (request.kind !== 'copy' || request.status !== 'done') throw refuse(404, 'not_found', 'There is no copy for that request.')
      const object = await deps.storage.send(new GetObjectCommand({ Bucket: deps.bucket, Key: copyKey(app.id, request.id) }))
      return { body: object.Body, name: `${app.slug ?? app.id}-data-${request.createdAt.toISOString().slice(0, 10)}.zip` }
    },

    /** Tell an app's owners, once, about each request that is waiting for them. */
    async tick() {
      const untold = await db
        .select({ request: schema.dataRequests, app: schema.apps })
        .from(schema.dataRequests)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.dataRequests.appId))
        .where(and(eq(schema.dataRequests.status, 'open'), isNull(schema.dataRequests.ownerToldAt)))
      for (const { request, app } of untold) {
        const [mine] = await db
          .update(schema.dataRequests)
          .set({ ownerToldAt: new Date() })
          .where(and(eq(schema.dataRequests.id, request.id), isNull(schema.dataRequests.ownerToldAt)))
          .returning({ id: schema.dataRequests.id })
        if (!mine) continue
        const asks = request.kind === 'copy' ? 'a copy of the information you hold about them' : 'you to delete the information you hold about them'
        await notify.tell(app.workspaceId, 'attention', {
          subject: `${app.name}: someone asked about their data`,
          text: `${request.name ?? request.contact} asked for ${asks}. The law gives people this right. Approve or decline the request under Settings.`,
          path: `/apps/${app.id}?view=dashboard&section=settings`,
        })
      }
    },
  }
}

export type Privacy = ReturnType<typeof createPrivacy>
