import { schema, type Db } from '@bms/db'
import type { RunEvent } from '@bms/shared/workspace'
import { and, asc, eq, gt, sql } from 'drizzle-orm'
import type { FastifyBaseLogger, FastifyReply } from 'fastify'
import pg from 'pg'

/**
 * Run events. A run's progress is written to Postgres and announced with NOTIFY; every API
 * process listens and passes the news on to the browsers watching that app over server-sent
 * events. LISTEN needs a connection of its own straight to Postgres, not through PgBouncer.
 */

const CHANNEL = 'run_events'

type Listener = (event: RunEvent) => void
type Row = typeof schema.runEvents.$inferSelect

const toEvent = (row: Row) => ({ id: row.id, runId: row.runId, at: row.createdAt.toISOString(), type: row.type, data: row.data }) as RunEvent

export function createEvents(db: Db, directUrl: string, log: FastifyBaseLogger) {
  const watching = new Map<string, Set<Listener>>()
  let client: pg.Client | null = null
  let closed = false

  /** Keep one listening connection open, reconnecting when it drops. */
  async function listen() {
    if (closed) return
    const next = new pg.Client({ connectionString: directUrl })
    const retry = () => {
      if (client !== next) return
      client = null
      next.end().catch(() => {})
      setTimeout(() => void listen(), 2000)
    }
    client = next
    next.on('error', retry)
    next.on('end', retry)
    next.on('notification', (message) => {
      const [appId, id] = (message.payload ?? '').split(':')
      const listeners = appId ? watching.get(appId) : undefined
      if (!listeners?.size) return
      db.select()
        .from(schema.runEvents)
        .where(eq(schema.runEvents.id, Number(id)))
        .limit(1)
        .then(([row]) => row && listeners.forEach((send) => send(toEvent(row))))
        .catch((err: unknown) => log.error(err))
    })
    try {
      await next.connect()
      await next.query(`LISTEN ${CHANNEL}`)
    } catch (err) {
      log.error(err)
      retry()
    }
  }
  void listen()

  return {
    /** Record something a run did and tell everyone watching the app. */
    async emit(appId: string, runId: string, type: RunEvent['type'], data: Record<string, unknown> = {}) {
      const [row] = await db.insert(schema.runEvents).values({ appId, runId, type, data }).returning({ id: schema.runEvents.id })
      await db.execute(sql`select pg_notify(${CHANNEL}, ${`${appId}:${row!.id}`})`)
    },

    /** Hold a browser's connection open and send it the app's events as they happen. */
    async stream(appId: string, reply: FastifyReply, after: number | null) {
      reply.hijack()
      const res = reply.raw
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        // Tells a proxy in front not to hold the stream back.
        'x-accel-buffering': 'no',
      })
      const send: Listener = (event) => res.write(`id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`)

      // A browser that reconnects says which event it saw last; send what it missed.
      if (after !== null) {
        const missed = await db
          .select()
          .from(schema.runEvents)
          .where(and(eq(schema.runEvents.appId, appId), gt(schema.runEvents.id, after)))
          .orderBy(asc(schema.runEvents.id))
          .limit(200)
        missed.forEach((row) => send(toEvent(row)))
      }

      const listeners = watching.get(appId) ?? new Set()
      watching.set(appId, listeners.add(send))
      const beat = setInterval(() => res.write(': keep-alive\n\n'), 25_000)
      res.on('close', () => {
        clearInterval(beat)
        listeners.delete(send)
        if (!listeners.size) watching.delete(appId)
      })
    },

    async close() {
      closed = true
      await client?.end().catch(() => {})
    },
  }
}

export type Events = ReturnType<typeof createEvents>
