import { schema, type Db } from '@bms/db'
import { inArray, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { Mailer as PlatformMailer } from '../../core/mail'
import type { Metrics } from '../admin/metrics'
import { RATE_CHECKED } from '../usage/rates'

/** A backup older than this is a problem: it runs every night. */
export const BACKUP_DUE_HOURS = 26
/** The rand's rate is read every day; unread this long, AI costs are counted at an old rate. */
export const RATE_DUE_HOURS = 48
const DISK_FULL = 0.85
const STATE = 'watch_problems'

type Problem = { key: string; text: string }
type Mailer = Pick<PlatformMailer, 'send' | 'text'>

/** When the database and the stored files were last copied off-site. Null when never. */
export async function lastBackups(db: Db): Promise<{ database: Date | null; files: Date | null }> {
  const rows = await db.select().from(schema.platformMeta).where(inArray(schema.platformMeta.key, ['backup_database', 'backup_files']))
  const at = (key: string) => {
    const row = rows.find((r) => r.key === key)
    return row ? new Date(row.value) : null
  }
  return { database: at('backup_database'), files: at('backup_files') }
}

/**
 * Every minute the platform looks at itself, and tells the team by text and email when
 * something goes wrong and again when it is fixed: a server not ready, a disk nearly full,
 * the database's changes not reaching the backup, or a nightly backup missing.
 */
export function createWatch(deps: { db: Db; mail: Mailer; metrics: Metrics; alertPhone?: string; alertEmail?: string; log: FastifyBaseLogger }) {
  const { db, mail, metrics, log } = deps
  const bootedAt = new Date()

  async function problems(): Promise<Problem[]> {
    const found: Problem[] = []
    const [nodes, disks, archiver, backups, installed] = await Promise.all([
      metrics.nodes(),
      metrics.disks(),
      db.execute<{ failing: boolean }>(sql`select coalesce(last_failed_time > coalesce(last_archived_time, 'epoch'), false) as failing from pg_stat_archiver`),
      lastBackups(db),
      db.select().from(schema.platformMeta).where(inArray(schema.platformMeta.key, ['installed_at', RATE_CHECKED])),
    ])
    if (nodes === null) found.push({ key: 'metrics', text: 'The servers’ figures cannot be read.' })
    for (const node of nodes ?? []) if (!node.ready) found.push({ key: `node:${node.name}`, text: `Server ${node.name} is not ready.` })
    for (const disk of disks ?? [])
      if (disk.used > DISK_FULL) found.push({ key: `disk:${disk.node}`, text: `Server ${disk.node}'s disk is ${Math.round(disk.used * 100)}% full.` })
    if (archiver.rows[0]?.failing) found.push({ key: 'archive', text: 'Database changes are not reaching the backup.' })

    // A new platform gets a day to make its first backups.
    const meta = (key: string) => installed.find((m) => m.key === key)
    const since = meta('installed_at') ? new Date(meta('installed_at')!.value) : new Date()
    const due = Date.now() - BACKUP_DUE_HOURS * 3_600_000
    if ((backups.database ?? since).getTime() < due) found.push({ key: 'backup:database', text: 'The nightly database backup has not run.' })
    if ((backups.files ?? since).getTime() < due) found.push({ key: 'backup:files', text: 'The nightly file backup has not run.' })
    // Before the first good read, the two days count from when this server started.
    const rateRead = meta(RATE_CHECKED) ? new Date(meta(RATE_CHECKED)!.value) : bootedAt
    if (rateRead.getTime() < Date.now() - RATE_DUE_HOURS * 3_600_000) {
      found.push({ key: 'rate', text: 'The rand to dollar rate has not been read for two days. AI costs count at the last rate; set one with ops rate:set if the feed stays down.' })
    }
    return found
  }

  async function tell(text: string) {
    log.warn({ alert: text }, 'watch')
    const sending: Promise<unknown>[] = []
    if (deps.alertPhone) sending.push(mail.text({ to: deps.alertPhone, text }))
    if (deps.alertEmail) sending.push(mail.send({ to: deps.alertEmail, subject: text.split('\n')[0]!, text }))
    await Promise.all(sending)
  }

  return {
    async tick() {
      const now = await problems()
      const [row] = await db.select().from(schema.platformMeta).where(inArray(schema.platformMeta.key, [STATE]))
      const before = row ? (JSON.parse(row.value) as Problem[]) : []
      const started = now.filter((p) => !before.some((b) => b.key === p.key))
      const fixed = before.filter((b) => !now.some((p) => p.key === b.key))
      if (!started.length && !fixed.length) return
      const value = JSON.stringify(now)
      await db.insert(schema.platformMeta).values({ key: STATE, value }).onConflictDoUpdate({ target: schema.platformMeta.key, set: { value, updatedAt: new Date() } })
      const lines = [...started.map((p) => `Problem: ${p.text}`), ...fixed.map((p) => `Fixed: ${p.text}`)]
      await tell(lines.join('\n'))
    },
  }
}

export type Watch = ReturnType<typeof createWatch>
