import { createHash } from 'node:crypto'
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import type { AuditRow } from '@bms/shared/admin'
import { and, asc, desc, eq, gte, ilike, lt, or } from 'drizzle-orm'
import type { FastifyRequest } from 'fastify'

/**
 * The audit log: every action by the BMS Lab team, by clients and by the system, one plain
 * sentence each. Rows are only ever added; the database itself refuses a change or a delete.
 *
 * Each night the day's rows are written to storage as one file that starts with the SHA-256
 * of the file before it, so a row changed or removed after the fact breaks the chain and shows.
 */

type Refs = { workspaceId?: string | null; appId?: string | null }
type Row = typeof schema.auditLog.$inferSelect

const META = 'audit_export'
const exportKey = (day: string) => `audit/${day}.jsonl`
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

/** The day a moment falls on in South Africa, as YYYY-MM-DD. */
const dayOf = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(at)
const startOf = (day: string) => new Date(`${day}T00:00:00+02:00`)
const dayAfter = (day: string) => dayOf(new Date(startOf(day).getTime() + 26 * 60 * 60 * 1000))

/** An address as the log shows it: enough to tell networks apart, not enough to name a household. */
export function maskIp(origin: string): string {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.\d+\.\d+$/.exec(origin)
  if (v4) return `${v4[1]}.${v4[2]}.x.x`
  if (origin.includes(':')) return `${origin.split(':').slice(0, 2).join(':')}:x`
  return origin
}

const csvCell = (text: string) => (/[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text)

export function createAudit(deps: { db: Db; storage?: S3Client; bucket?: string }) {
  const { db } = deps
  const write = async (row: typeof schema.auditLog.$inferInsert) => void (await db.insert(schema.auditLog).values(row))

  const toRow = (r: Row): AuditRow => ({ id: r.id, at: r.at.toISOString(), actor: r.actor, who: r.who, role: r.role, action: r.action, origin: maskIp(r.origin) })

  function matching(filter: { actor?: schema.AuditActor; search?: string }) {
    const q = filter.search?.trim()
    return and(
      filter.actor ? eq(schema.auditLog.actor, filter.actor) : undefined,
      q ? or(ilike(schema.auditLog.who, `%${q}%`), ilike(schema.auditLog.action, `%${q}%`), ilike(schema.auditLog.role, `%${q}%`)) : undefined,
    )
  }

  /** One day's rows as the export holds them: a first line naming the day and the file before it, then a row a line. */
  async function fileFor(day: string, previous: string | null) {
    const rows = await db
      .select()
      .from(schema.auditLog)
      .where(and(gte(schema.auditLog.at, startOf(day)), lt(schema.auditLog.at, startOf(dayAfter(day)))))
      .orderBy(asc(schema.auditLog.id))
    const lines = rows.map((r) => JSON.stringify({ id: r.id, at: r.at.toISOString(), actor: r.actor, who: r.who, role: r.role, action: r.action, origin: r.origin, userId: r.userId, workspaceId: r.workspaceId, appId: r.appId }))
    return [JSON.stringify({ day, previous, rows: rows.length }), ...lines].join('\n') + '\n'
  }

  const storage = () => {
    if (!deps.storage || !deps.bucket) throw new Error('The audit export needs storage')
    return { s3: deps.storage, bucket: deps.bucket }
  }

  return {
    /** Something one of the BMS Lab team did in the admin console. */
    team: (req: FastifyRequest, action: string, refs: Refs = {}) =>
      write({ actor: 'team', who: req.viewer!.user.name ?? req.viewer!.user.email, role: 'BMS Lab team', action, origin: req.ip, userId: req.viewer!.user.id, ...refs }),

    /** Something a client did in the studio. */
    client: (req: FastifyRequest, action: string, refs: Refs = {}) =>
      write({
        actor: 'client',
        who: req.viewer!.user.name ?? req.viewer!.user.email,
        role: `Client ${req.viewer!.role ?? 'user'}`,
        action,
        origin: req.ip,
        userId: req.viewer!.user.id,
        workspaceId: req.viewer!.workspace?.id,
        ...refs,
      }),

    /** Something the platform did by itself. `part` says which part: Safety, Build runner, Billing. */
    system: (part: string, action: string, refs: Refs = {}) => write({ actor: 'system', who: 'System', role: part, action, origin: 'api', ...refs }),

    /** Something done with an operator command, on the server itself. */
    command: (action: string) => write({ actor: 'team', who: 'Operator command', role: 'Server access', action, origin: 'api' }),

    async list(filter: { actor?: schema.AuditActor; search?: string }): Promise<AuditRow[]> {
      const rows = await db.select().from(schema.auditLog).where(matching(filter)).orderBy(desc(schema.auditLog.id)).limit(200)
      return rows.map(toRow)
    },

    async csv(filter: { actor?: schema.AuditActor; search?: string }): Promise<string> {
      const rows = await db.select().from(schema.auditLog).where(matching(filter)).orderBy(desc(schema.auditLog.id)).limit(20_000)
      const lines = rows.map(toRow).map((r) => [r.at, r.who, r.role, r.action, r.origin].map(csvCell).join(','))
      return ['When,Who,Role,Action,Where', ...lines].join('\n') + '\n'
    },

    /** When the last nightly export covered, or null before the first. */
    async lastExport(): Promise<string | null> {
      const [meta] = await db.select().from(schema.platformMeta).where(eq(schema.platformMeta.key, META)).limit(1)
      return meta ? (JSON.parse(meta.value) as { day: string }).day : null
    },

    /**
     * Write the export of every day that has ended and has none yet, oldest first. Safe to call
     * at any time and as often as wanted. Gives back the days it wrote.
     */
    async exportDue(now = new Date()): Promise<string[]> {
      const { s3, bucket } = storage()
      const [meta] = await db.select().from(schema.platformMeta).where(eq(schema.platformMeta.key, META)).limit(1)
      let last = meta ? (JSON.parse(meta.value) as { day: string; hash: string }) : null
      const [first] = last ? [] : await db.select({ at: schema.auditLog.at }).from(schema.auditLog).orderBy(asc(schema.auditLog.id)).limit(1)
      if (!last && !first) return []
      const today = dayOf(now)
      const written: string[] = []
      for (let day = last ? dayAfter(last.day) : dayOf(first!.at); day < today; day = dayAfter(day)) {
        const body = await fileFor(day, last?.hash ?? null)
        await s3.send(new PutObjectCommand({ Bucket: bucket, Key: exportKey(day), Body: body, ContentType: 'application/x-ndjson' }))
        last = { day, hash: sha256(body) }
        const value = JSON.stringify(last)
        await db.insert(schema.platformMeta).values({ key: META, value }).onConflictDoUpdate({ target: schema.platformMeta.key, set: { value, updatedAt: new Date() } })
        written.push(day)
      }
      return written
    },

    /**
     * Read every export back and check it: each file names the hash of the one before it, and
     * holds exactly the rows the database has for that day now.
     */
    async verify(): Promise<{ days: number; problems: string[] }> {
      const { s3, bucket } = storage()
      const days: string[] = []
      for (let token: string | undefined; ; ) {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'audit/', ContinuationToken: token }))
        for (const object of page.Contents ?? []) days.push(object.Key!.slice('audit/'.length, -'.jsonl'.length))
        token = page.NextContinuationToken
        if (!token) break
      }
      days.sort()
      const problems: string[] = []
      let previous: string | null = null
      for (const day of days) {
        const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: exportKey(day) }))
        const body = await object.Body!.transformToString()
        const head = JSON.parse(body.slice(0, body.indexOf('\n'))) as { previous: string | null }
        if (head.previous !== previous) problems.push(`${day}: does not follow the export before it`)
        if (body !== (await fileFor(day, head.previous))) problems.push(`${day}: the database no longer holds what was exported`)
        previous = sha256(body)
      }
      return { days: days.length, problems }
    },
  }
}

export type Audit = ReturnType<typeof createAudit>
