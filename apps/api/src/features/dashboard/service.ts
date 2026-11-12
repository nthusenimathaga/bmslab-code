import { createReadStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import {
  maskPhone,
  type AppUsers,
  type Connections,
  type DataRows,
  type DataTables,
  type Env,
  type ExportState,
  type FileEntry,
  type Files,
  type HealthLine,
  type LogEntry,
  type Messages,
  type Overview,
  type PaymentKeys,
  type Payments,
  type RowValues,
  type Settings,
} from '@bms/shared/dashboard'
import { payfastApi, payfastKeysLookRight, type PayfastKeys } from '@bms/providers'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { z } from 'zod'
import type { AppsConfig } from '../../core/config'
import { refuse, type Member } from '../../core/http'
import { zipWriter } from '../../core/zip'
import { BUCKET_BYTES, PURGE_DAYS, type AppService } from '../apps/service'
import { findApp } from '../briefs/service'
import type { RunService } from '../builds/service'
import { addRow, changeRow, changeUser, figure, inviteUser, listTables, listUsers, readRows, series, tableCsv, withDatabase } from './database'
import type { Logs, LogType } from './logs'
import type { Privacy } from '../privacy/service'
import { certificateLine, uptimeLine, type Health } from '../health/service'
import { BACKUP_DUE_HOURS, lastBackups } from '../watch/service'

/** Every version is checked by the nine build checks before it can run. */
const CHECKS = 9

/**
 * The dashboard: an app's own data as the studio shows it, in Test or in Live.
 * It reads the same stores the app writes to, so there is no copy to keep in step. In Test the
 * owner can add and change things; in Live the studio's database role and bucket key can only
 * read, and every look is written to the Live read log.
 */

const EXPORT_HOURS = 24
const HOUR = 60 * 60 * 1000
/** PayFast is the first provider. The others are shown so owners know they are coming. */
const providers = ['PayFast', 'Yoco', 'Paystack']
const PAYFAST = 'payfast'
/** The sign-in tables an export leaves out: they hold password hashes, sessions and one-time codes. */
const SECRET_TABLES = ['auth_sessions', 'auth_accounts', 'auth_verifications', 'auth_rate_limits']

/** A file's key in a bucket: path parts with nothing empty and no way up. */
export function fileKey(input: string): string {
  const key = input.trim()
  if (!key || key.length > 512 || key.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    throw refuse(400, 'invalid', 'That file name is not allowed.')
  }
  return key
}

/** An email address or a South African phone number, as testers are kept. */
export function testerContact(input: string): string {
  const text = input.trim()
  if (text.includes('@')) {
    const email = z.email().safeParse(text.toLowerCase())
    if (email.success) return email.data
  } else {
    const phone = parsePhoneNumberFromString(text, 'ZA')
    if (phone?.isValid()) return phone.number
  }
  throw refuse(400, 'invalid', 'Enter an email address or a phone number.')
}

/** Storage answers 403 when the studio's Live key, which can only read, is asked to change something. */
const viewOnly = (err: unknown): never => {
  if ((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 403) {
    throw refuse(403, 'view_only', 'Live is view only. Switch to Test to make changes.')
  }
  throw err
}

export function createDashboard(deps: {
  db: Db
  apps: AppService
  runs: RunService
  logs: Logs
  privacy: Privacy
  health: Health
  config: AppsConfig & { PAYFAST_ONLINE: boolean }
  storage: S3Client
  log: FastifyBaseLogger
}) {
  const { db, apps, logs, config } = deps

  /**
   * One of an app's environments, for one section of the dashboard. Refuses while the
   * environment runs nothing, and writes every look at Live to the Live read log.
   */
  async function open(viewer: Member, appId: string, env: Env, section: string, target = '') {
    const app = await findApp(db, viewer, appId)
    const running = await apps.running(app.id, env)
    if (!app.slug || !running) {
      throw env === 'live'
        ? refuse(409, 'not_published', 'Not online yet. Publish your app to see it here.')
        : refuse(409, 'not_built', 'App not ready yet.')
    }
    if (env === 'live') await db.insert(schema.liveReadLog).values({ appId: app.id, userId: viewer.user.id, section, target })
    return { app: { ...app, slug: app.slug }, env, ...running, database: () => apps.databaseUrl(app.id, env) }
  }

  /** Everything in an app's bucket for one environment. */
  async function listFiles(appId: string, env: Env): Promise<FileEntry[]> {
    const bucket = await apps.bucket(appId, env)
    const files: FileEntry[] = []
    for (let token: string | undefined; ; ) {
      const page = await bucket.s3.send(new ListObjectsV2Command({ Bucket: bucket.name, ContinuationToken: token }))
      for (const o of page.Contents ?? []) files.push({ key: o.Key ?? '', size: o.Size ?? 0, at: (o.LastModified ?? new Date()).toISOString() })
      token = page.NextContinuationToken
      if (!token) break
    }
    return files
  }

  const fileBytes = async (appId: string, env: Env) => (await listFiles(appId, env)).reduce((sum, f) => sum + f.size, 0)

  const exportKey = (appId: string, id: string) => `exports/${appId}/${id}.zip`
  const exportState = (row: typeof schema.exports.$inferSelect): ExportState => ({
    id: row.id,
    env: row.env,
    status: row.status,
    at: row.createdAt.toISOString(),
    expiresAt: row.finishedAt && row.status === 'done' ? new Date(row.finishedAt.getTime() + EXPORT_HOURS * HOUR).toISOString() : null,
  })

  /** Write every table as CSV and every file into one zip, and keep it in the platform bucket. */
  async function writeExport(row: typeof schema.exports.$inferSelect) {
    const dir = await mkdtemp(join(tmpdir(), 'export-'))
    try {
      const path = join(dir, 'export.zip')
      const zip = zipWriter(path)
      await withDatabase(await apps.databaseUrl(row.appId, row.env, true), async (database) => {
        const tables = await database.query<{ name: string }>(
          `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`,
        )
        for (const { name } of tables.rows) {
          if (!SECRET_TABLES.includes(name)) await zip.add(`data/${name}.csv`, await tableCsv(database, name, true))
        }
      })
      const bucket = await apps.bucket(row.appId, row.env)
      for (let token: string | undefined; ; ) {
        const page = await bucket.s3.send(new ListObjectsV2Command({ Bucket: bucket.name, ContinuationToken: token }))
        for (const object of page.Contents ?? []) {
          const got = await bucket.s3.send(new GetObjectCommand({ Bucket: bucket.name, Key: object.Key }))
          await zip.add(`files/${object.Key}`, Buffer.from(await got.Body!.transformToByteArray()))
        }
        token = page.NextContinuationToken
        if (!token) break
      }
      const bytes = await zip.close()
      await deps.storage.send(
        new PutObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: exportKey(row.appId, row.id), Body: createReadStream(path), ContentLength: bytes, ContentType: 'application/zip' }),
      )
      await db.update(schema.exports).set({ status: 'done', bytes, finishedAt: new Date() }).where(eq(schema.exports.id, row.id))
    } catch (err) {
      deps.log.error({ err }, `export ${row.id} failed`)
      await db.update(schema.exports).set({ status: 'failed', finishedAt: new Date() }).where(eq(schema.exports.id, row.id))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  return {
    /** An export that was being written when the API last stopped will never finish. */
    async start() {
      await db.update(schema.exports).set({ status: 'failed', finishedAt: new Date() }).where(eq(schema.exports.status, 'running'))
    },

    async overview(viewer: Member, appId: string, env: Env): Promise<Overview> {
      const at = await open(viewer, appId, env, 'overview')
      const metrics = at.manifest?.metrics
      // The app's own figures are its builder's SQL, so they run as the role that can only read.
      const [figures, points, users, recordBytes] = await withDatabase(await apps.databaseUrl(at.app.id, env, true), async (database) => {
        const values = []
        for (const kpi of metrics?.kpis ?? []) values.push({ label: kpi.label, format: kpi.format, value: await figure(database, kpi.sql) })
        return [
          values,
          metrics?.series ? await series(database, metrics.series.sql) : null,
          await figure(database, 'select count(*) from auth_users'),
          await figure(database, 'select pg_database_size(current_database())'),
        ] as const
      })
      const [version] = await db
        .select({ createdAt: schema.versions.createdAt, checks: schema.versions.checks })
        .from(schema.versions)
        .where(and(eq(schema.versions.appId, at.app.id), eq(schema.versions.n, at.version)))
        .limit(1)
      const state = await apps.state(at.app.id, env)
      const paused = env === 'live' && Boolean(at.app.pausedAt)
      const host = new URL(env === 'live' ? await apps.primaryUrl(at.app) : apps.previewUrl(at.app.slug)).host
      const [certificate, backups, uptime] = await Promise.all([
        deps.health.certificate(host),
        lastBackups(db),
        env === 'live' ? deps.health.uptime(at.app.id) : null,
      ])
      // The records and the files are backed up apart; the older of the two is what counts.
      const backedUp = backups.database && backups.files ? new Date(Math.min(backups.database.getTime(), backups.files.getTime())) : null
      const health: HealthLine[] = [
        {
          name: 'Checks',
          ...(version === undefined
            ? { text: 'Not known', ok: null }
            : version.checks >= CHECKS
              ? { text: `All ${CHECKS} passed`, ok: true }
              : { text: `${version.checks} of ${CHECKS} passed`, ok: false }),
        },
        { name: 'Certificate', ...certificateLine(certificate) },
        {
          name: 'Last backup',
          ...(backedUp
            ? { text: 'Every night', at: backedUp.toISOString(), ok: Date.now() - backedUp.getTime() < BACKUP_DUE_HOURS * HOUR }
            : { text: 'Tonight, the first one', ok: null }),
        },
        ...(env === 'live' ? [{ name: 'Uptime', ...uptimeLine(uptime) }] : []),
      ]
      return {
        visits: await logs.visits(config.PLATFORM_NAMESPACE, host),
        visitors: await logs.visitors(config.PLATFORM_NAMESPACE, host),
        users,
        spaceBytes: (recordBytes ?? 0) + (await fileBytes(at.app.id, env)),
        // A Live app nobody has opened for a while sleeps, and wakes on the next visit: to the owner that is still open.
        status: paused
          ? { text: 'Paused (resume it in Settings)', ok: false }
          : state === 'running' || (env === 'live' && state === 'stopped')
            ? { text: 'Online & open', ok: true }
            : state === 'starting'
              ? { text: 'Starting up…', ok: true }
              : { text: 'Not running', ok: false },
        changedAt: version?.createdAt.toISOString() ?? null,
        figures,
        series: metrics?.series && points ? { label: metrics.series.label, points } : null,
        activity: await logs.activity(at.app.id, env),
        health,
      }
    },

    async tables(viewer: Member, appId: string, env: Env): Promise<DataTables> {
      const at = await open(viewer, appId, env, 'data')
      return withDatabase(await at.database(), listTables)
    },

    async rows(viewer: Member, appId: string, env: Env, table: string, search: string, offset: number): Promise<DataRows> {
      const at = await open(viewer, appId, env, 'data', table)
      return withDatabase(await at.database(), (database) => readRows(database, table, search, offset))
    },

    async addRow(viewer: Member, appId: string, env: Env, table: string, values: RowValues) {
      const at = await open(viewer, appId, env, 'data', table)
      await withDatabase(await at.database(), (database) => addRow(database, table, values))
    },

    async changeRow(viewer: Member, appId: string, env: Env, table: string, id: string, values: RowValues) {
      const at = await open(viewer, appId, env, 'data', table)
      await withDatabase(await at.database(), (database) => changeRow(database, table, id, values))
    },

    async tableCsv(viewer: Member, appId: string, env: Env, table: string): Promise<string> {
      const at = await open(viewer, appId, env, 'data', `${table} (export)`)
      return withDatabase(await at.database(), (database) => tableCsv(database, table))
    },

    async users(viewer: Member, appId: string, env: Env, role: string, search: string): Promise<AppUsers> {
      const at = await open(viewer, appId, env, 'users')
      return withDatabase(await at.database(), (database) => listUsers(database, role, search))
    },

    async changeUser(viewer: Member, appId: string, env: Env, userId: string, change: { role?: string; blocked?: boolean }) {
      const at = await open(viewer, appId, env, 'users', userId)
      await withDatabase(await at.database(), (database) => changeUser(database, userId, change))
    },

    /**
     * Add someone to the app with a role, and send them its address. The message goes out as
     * the app's own, through the gateway, so in Test it reaches only the team and testers.
     */
    async inviteUser(viewer: Member, appId: string, env: Env, person: { name: string; contact: string; role: string }) {
      const at = await open(viewer, appId, env, 'users', 'invite')
      const contact = testerContact(person.contact)
      const byEmail = contact.includes('@')
      await withDatabase(await at.database(), (database) => inviteUser(database, { name: person.name, email: byEmail ? contact : null, phone: byEmail ? null : contact, role: person.role }))
      const business = at.app.businessName ?? at.app.name
      const url = env === 'live' ? await apps.primaryUrl(at.app) : apps.previewUrl(at.app.slug)
      const sent = byEmail
        ? await apps.asApp(at.app.id, env, '/v1/email', { to: contact, subject: `You have been added to ${business}`, text: `Hello ${person.name},\n\nYou have been added to ${business} as ${person.role}. Sign in with this email address:\n${url}` })
        : await apps.asApp(at.app.id, env, '/v1/sms', { to: contact, text: `You have been added as ${person.role}. Sign in with this number: ${url}` })
      return { sent: sent.ok, reason: sent.ok ? null : (sent.body?.message ?? 'The invitation could not be sent.') }
    },

    async files(viewer: Member, appId: string, env: Env): Promise<Files> {
      const at = await open(viewer, appId, env, 'files')
      const files = await listFiles(at.app.id, env)
      files.sort((a, b) => b.at.localeCompare(a.at))
      return { files, usedBytes: files.reduce((sum, f) => sum + f.size, 0), quotaBytes: BUCKET_BYTES }
    },

    async file(viewer: Member, appId: string, env: Env, key: string) {
      const at = await open(viewer, appId, env, 'files', key)
      const bucket = await apps.bucket(at.app.id, env)
      const object = await bucket.s3.send(new GetObjectCommand({ Bucket: bucket.name, Key: fileKey(key) })).catch((err: Error) => {
        if (err.name === 'NoSuchKey') throw refuse(404, 'not_found', 'We can’t find that file.')
        throw err
      })
      return { body: object.Body, type: object.ContentType ?? 'application/octet-stream', name: key.split('/').at(-1)! }
    },

    async putFile(viewer: Member, appId: string, env: Env, key: string, type: string, body: Buffer) {
      const at = await open(viewer, appId, env, 'files', key)
      const bucket = await apps.bucket(at.app.id, env)
      await bucket.s3.send(new PutObjectCommand({ Bucket: bucket.name, Key: fileKey(key), Body: body, ContentType: type })).catch(viewOnly)
    },

    async deleteFile(viewer: Member, appId: string, env: Env, key: string) {
      const at = await open(viewer, appId, env, 'files', key)
      const bucket = await apps.bucket(at.app.id, env)
      await bucket.s3.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: fileKey(key) })).catch(viewOnly)
    },

    async messages(viewer: Member, appId: string, env: Env): Promise<Messages> {
      const at = await open(viewer, appId, env, 'messages')
      const inEnv = and(eq(schema.messageLog.appId, at.app.id), eq(schema.messageLog.env, env))
      const log = await db.select().from(schema.messageLog).where(inEnv).orderBy(desc(schema.messageLog.createdAt)).limit(100)
      // "Today" is the day in South Africa.
      const today = await db
        .select({ channel: schema.messageLog.channel, n: sql<number>`count(*)::int` })
        .from(schema.messageLog)
        .where(and(inEnv, inArray(schema.messageLog.status, ['sent', 'delivered', 'bounced', 'complained', 'queued']), sql`${schema.messageLog.createdAt} >= date_trunc('day', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'`))
        .groupBy(schema.messageLog.channel)
      const testers = await db.select({ contact: schema.testers.contact }).from(schema.testers).where(eq(schema.testers.appId, at.app.id)).orderBy(schema.testers.createdAt)
      const [plan] = await db.select().from(schema.plansCatalog).where(eq(schema.plansCatalog.key, viewer.workspace.plan)).limit(1)
      return {
        smsPrefix: `${at.app.businessName ?? at.app.name}:`,
        emailFrom: `${at.app.slug}@${config.MAIL_DOMAIN}`,
        today: { sms: today.find((t) => t.channel === 'sms')?.n ?? 0, email: today.find((t) => t.channel === 'email')?.n ?? 0 },
        limit: { sms: plan?.dailySms ?? 0, email: plan?.dailyEmails ?? 0 },
        stopped: at.app.stoppedAt ? (at.app.stoppedReason ?? 'BMS Lab has stopped this app from sending.') : null,
        log: log.map((m) => ({
          id: m.id,
          channel: m.channel,
          to: m.channel === 'sms' ? maskPhone(m.recipient) : m.recipient,
          text: m.channel === 'email' ? (m.subject ?? '') : m.body,
          status: m.status,
          detail: m.detail,
          at: m.createdAt.toISOString(),
        })),
        testers: testers.map((t) => t.contact),
      }
    },

    async addTester(viewer: Member, appId: string, contact: string) {
      const app = await findApp(db, viewer, appId)
      await db.insert(schema.testers).values({ appId: app.id, contact: testerContact(contact), createdBy: viewer.user.id }).onConflictDoNothing()
    },

    async removeTester(viewer: Member, appId: string, contact: string) {
      const app = await findApp(db, viewer, appId)
      await db.delete(schema.testers).where(and(eq(schema.testers.appId, app.id), eq(schema.testers.contact, contact)))
    },

    /** The business's own payment keys, and the newest payments of the environment being looked at. */
    async payments(viewer: Member, appId: string, env: Env): Promise<Payments> {
      const app = await findApp(db, viewer, appId)
      const manifest = ((await apps.running(app.id, 'test')) ?? (await apps.running(app.id, 'live')))?.manifest
      const shown = async (of: Env): Promise<PaymentKeys> => {
        const keys = await apps.paymentKeys<PayfastKeys>(app.id, of, PAYFAST)
        return keys && { merchantId: keys.merchantId, verifiedAt: keys.verifiedAt }
      }
      const keys = app.slug ? { test: await shown('test'), live: await shown('live') } : { test: null, live: null }
      if (env === 'live' && app.slug) await db.insert(schema.liveReadLog).values({ appId: app.id, userId: viewer.user.id, section: 'payments' })
      const recent = await db
        .select()
        .from(schema.payments)
        .where(and(eq(schema.payments.appId, app.id), eq(schema.payments.env, env)))
        .orderBy(desc(schema.payments.createdAt))
        .limit(50)
      return {
        built: Boolean(manifest),
        used: Boolean(manifest?.capabilities.includes('payments')),
        providers: providers.map((name) => ({ name, available: name === 'PayFast', connected: name === 'PayFast' && Boolean(keys[env]) })),
        keys,
        recent: recent.map((p) => ({ id: p.id, description: p.description, payer: p.payer, amountCents: p.amountCents, status: p.status, at: (p.paidAt ?? p.createdAt).toISOString() })),
        canManage: viewer.role !== 'viewer',
      }
    },

    /**
     * "Save and verify": the keys are kept only if PayFast accepts them. A Test version uses
     * PayFast's sandbox, so its keys are checked there; Live keys are checked against PayFast itself.
     */
    async savePaymentKeys(viewer: Member, appId: string, env: Env, keys: PayfastKeys) {
      const app = await findApp(db, viewer, appId)
      if (!app.slug) throw refuse(409, 'not_built', 'App not ready yet.')
      const accepted = config.PAYFAST_ONLINE
        ? await payfastApi(keys, env === 'test')
            .ping()
            .catch(() => {
              throw refuse(503, 'provider_unreachable', 'Couldn’t reach PayFast right now. Please try again.')
            })
        : payfastKeysLookRight(keys)
      if (!accepted) {
        throw refuse(400, 'not_verified', `PayFast did not accept that merchant ID and passphrase. Check them in your PayFast ${env === 'test' ? 'sandbox' : 'account'} under Settings, then try again.`)
      }
      await apps.setPaymentKeys(app.id, env, PAYFAST, { ...keys, verifiedAt: new Date().toISOString() })
    },

    async removePaymentKeys(viewer: Member, appId: string, env: Env) {
      const app = await findApp(db, viewer, appId)
      await apps.setPaymentKeys(app.id, env, PAYFAST, null)
    },

    /** What the app talks to, and the keys its builder asked the owner for. Each environment keeps its own values. */
    async connections(viewer: Member, appId: string, env: Env): Promise<Connections> {
      const app = await findApp(db, viewer, appId)
      const manifest = ((await apps.running(app.id, 'test')) ?? (await apps.running(app.id, 'live')))?.manifest
      const uses = (capability: string) => manifest?.capabilities.some((c) => c === capability)
      const signIn = manifest?.signIn ?? []
      const keys = []
      for (const slot of manifest?.keySlots ?? []) {
        const stored = await apps.ownerKey(app.id, env, slot.name)
        keys.push({ ...slot, value: stored && `•••• ${stored.value.length >= 8 ? stored.value.slice(-4) : ''}`.trim(), addedAt: stored?.updatedAt.toISOString() ?? null })
      }
      return {
        built: Boolean(manifest),
        builtIn: [
          ...(uses('auth') ? [{ name: 'Sign-in', status: signIn.length ? `Active · ${signIn.join(', ')}` : 'No way to sign in is on', ok: signIn.length > 0, section: 'users' as const }] : []),
          ...(uses('sms') ? [{ name: 'SMS', status: 'Active', ok: true, section: 'messages' as const }] : []),
          ...(uses('email') ? [{ name: 'Email', status: 'Active', ok: true, section: 'messages' as const }] : []),
          ...(uses('storage') ? [{ name: 'Files', status: 'Active', ok: true, section: 'files' as const }] : []),
          ...(uses('payments') ? [{ name: 'Payments', ...((await apps.paymentKeys(app.id, env, PAYFAST)) ? { status: 'PayFast linked', ok: true } : { status: 'Not linked', ok: false }), section: 'payments' as const }] : []),
        ],
        keys,
      }
    },

    /** Keep, replace or (with null) remove the value of a key the builder asked for. */
    async setKey(viewer: Member, appId: string, env: Env, name: string, value: string | null) {
      const app = await findApp(db, viewer, appId)
      const manifest = ((await apps.running(app.id, 'test')) ?? (await apps.running(app.id, 'live')))?.manifest
      if (!manifest?.keySlots.some((slot) => slot.name === name)) throw refuse(404, 'not_found', 'This app has no service code by that name.')
      await apps.setOwnerKey(app.id, env, name, value)
      // The first build may have been waiting for this key.
      if (env === 'test' && value !== null) await deps.runs.keysAdded(app.id).catch((err: unknown) => deps.log.error(err))
    },

    async logs(viewer: Member, appId: string, env: Env, options: { type?: LogType; search?: string; limit: number }): Promise<LogEntry[]> {
      const at = await open(viewer, appId, env, 'logs')
      const entries = await logs.entries(at.app.id, env, options)
      if (!entries) throw refuse(503, 'logs_unavailable', 'Activity history can’t be read right now. Try again in a minute.')
      return entries
    },

    async settings(viewer: Member, appId: string): Promise<Settings> {
      const app = await findApp(db, viewer, appId)
      const [latest] = await db.select().from(schema.exports).where(eq(schema.exports.appId, app.id)).orderBy(desc(schema.exports.createdAt)).limit(1)
      return {
        name: app.name,
        businessName: app.businessName ?? app.name,
        paused: Boolean(app.pausedAt),
        published: Boolean(await apps.running(app.id, 'live')),
        canManage: viewer.role === 'owner',
        export: latest ? exportState(latest) : null,
        purgeDays: PURGE_DAYS,
        privacy: await deps.privacy.notice(app, viewer.workspace),
        requests: await deps.privacy.requests(app.id),
        offline: app.offlineAt ? (app.stoppedReason ?? 'BMS Lab has taken this app offline.') : null,
      }
    },

    async saveSettings(viewer: Member, appId: string, change: { name: string; businessName: string }) {
      const app = await findApp(db, viewer, appId)
      await db.update(schema.apps).set({ name: change.name, businessName: change.businessName, updatedAt: new Date() }).where(eq(schema.apps.id, app.id))
      if (app.slug) await apps.renamed(app.id)
    },

    async setPaused(viewer: Member, appId: string, paused: boolean) {
      const app = await findApp(db, viewer, appId)
      if (!app.slug) throw refuse(409, 'not_built', 'App not ready yet.')
      await apps.setPaused(app.id, paused)
    },

    /**
     * Delete the app. It goes offline at once and leaves the apps list; its data is kept for
     * 30 days, in case this was a mistake, and then purged.
     */
    async deleteApp(viewer: Member, appId: string, typedName: string) {
      const app = await findApp(db, viewer, appId)
      if (typedName.trim() !== app.name) throw refuse(400, 'invalid', 'Type the app’s name exactly to delete it.')
      if (app.slug) await apps.takeOffline(app.id)
      else await db.update(schema.apps).set({ deletedAt: new Date() }).where(eq(schema.apps.id, app.id))
    },

    /** Start writing a copy of everything in one environment. It is ready when its state says done. */
    async startExport(viewer: Member, appId: string, env: Env): Promise<ExportState> {
      const at = await open(viewer, appId, env, 'export')
      // One export is kept for each app: a new one replaces the last.
      const old = await deps.storage.send(new ListObjectsV2Command({ Bucket: config.S3_PLATFORM_BUCKET, Prefix: `exports/${at.app.id}/` }))
      for (const object of old.Contents ?? []) await deps.storage.send(new DeleteObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: object.Key }))
      const [row] = await db.insert(schema.exports).values({ appId: at.app.id, env, createdBy: viewer.user.id }).returning()
      void writeExport(row!)
      return exportState(row!)
    },

    async exportFile(viewer: Member, appId: string, exportId: string) {
      const app = await findApp(db, viewer, appId)
      const [row] = z.uuid().safeParse(exportId).success
        ? await db.select().from(schema.exports).where(and(eq(schema.exports.id, exportId), eq(schema.exports.appId, app.id))).limit(1)
        : []
      const fresh = row?.status === 'done' && row.finishedAt && Date.now() - row.finishedAt.getTime() < EXPORT_HOURS * HOUR
      if (!row || !fresh) throw refuse(404, 'not_found', 'That export is no longer here. Exports are kept for 24 hours.')
      const object = await deps.storage.send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: exportKey(app.id, row.id) }))
      return { body: object.Body, bytes: row.bytes, name: `${app.slug ?? app.id}-${row.env}-${row.createdAt.toISOString().slice(0, 10)}.zip` }
    },
  }
}

export type Dashboard = ReturnType<typeof createDashboard>
