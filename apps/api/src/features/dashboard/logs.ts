import type { LogEntry } from '@bms/shared/dashboard'
import type { FastifyBaseLogger } from 'fastify'

/**
 * What an app logged, read from VictoriaLogs. Every pod's output is collected there, labelled
 * with its namespace and pod; the edge's access log is there too, which is where visits come from.
 *
 * An app's log holds two kinds of line the owner cares about: events its server recorded in
 * plain words (a sign-in, a message, whatever the app itself records), and errors.
 */

const DAY = 24 * 60 * 60 * 1000
export const LOG_DAYS = 30

/** A value inside a LogsQL query, quoted. */
const quoted = (value: string) => JSON.stringify(value)

/** The tabs on the Logs page, and the lines each one keeps. */
export const logTypes = { errors: 'level:>=50', payments: 'event:=payment', messages: 'event:=message', 'sign-ins': 'event:=sign-in' } as const
export type LogType = keyof typeof logTypes

export function createLogs(baseUrl: string, log: FastifyBaseLogger) {
  /** Run a query. Null when the log store cannot be reached, so a page can say so and carry on. */
  async function query(logsql: string, options: { days: number; limit?: number }): Promise<Record<string, string>[] | null> {
    try {
      const res = await fetch(`${baseUrl}/select/logsql/query`, {
        method: 'POST',
        body: new URLSearchParams({
          query: logsql,
          start: new Date(Date.now() - options.days * DAY).toISOString(),
          ...(options.limit && { limit: String(options.limit) }),
        }),
        signal: AbortSignal.timeout(8000),
      })
      if (!res.ok) throw new Error(`VictoriaLogs answered ${res.status}: ${await res.text()}`)
      return (await res.text())
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, string>)
    } catch (err) {
      log.warn({ err }, 'the log store could not be read')
      return null
    }
  }

  const count = async (logsql: string, days: number) => {
    const rows = await query(`${logsql} | stats count() as n`, { days })
    return rows ? Number(rows[0]?.n ?? 0) : null
  }

  const pages = (platformNamespace: string, host: string) =>
    `{kubernetes.pod_namespace=${quoted(platformNamespace)},kubernetes.container_name="caddy"} request.host:=${quoted(host)} request.method:=GET status:=200 resp_headers.Content-Type:"text/html"`

  const pod = (appId: string, env: 'test' | 'live') => `{kubernetes.pod_namespace=${quoted(`app-${appId}`)}} kubernetes.pod_name:${quoted(`${env}-`)}*`

  return {
    /** The app's events and errors, newest first. */
    async entries(appId: string, env: 'test' | 'live', options: { type?: LogType; search?: string; limit: number }): Promise<LogEntry[] | null> {
      const kind = options.type ? logTypes[options.type] : '(event:* or level:>=50)'
      const search = options.search ? ` ${quoted(options.search)}` : ''
      const rows = await query(`${pod(appId, env)} ${kind}${search} | fields _time, _msg, event`, { days: LOG_DAYS, limit: options.limit })
      return (
        rows
          ?.map((row) => ({ at: row._time ?? '', type: row.event || 'error', text: row._msg ?? '' }))
          .sort((a, b) => b.at.localeCompare(a.at)) ?? null
      )
    },

    /** What the app recorded lately, without the errors. */
    async activity(appId: string, env: 'test' | 'live'): Promise<LogEntry[]> {
      const rows = await query(`${pod(appId, env)} event:* | fields _time, _msg, event`, { days: 7, limit: 6 })
      return (rows ?? []).map((row) => ({ at: row._time ?? '', type: row.event ?? '', text: row._msg ?? '' })).sort((a, b) => b.at.localeCompare(a.at))
    },

    errors: (appId: string, env: 'test' | 'live') => count(`${pod(appId, env)} level:>=50`, 7),

    /** Pages the edge served for an address in the last week. Files, pictures and API calls are not visits. */
    visits: (platformNamespace: string, host: string) => count(pages(platformNamespace, host), 7),

    /** Different connections that opened a page in the last week: about how many people came. */
    async visitors(platformNamespace: string, host: string) {
      const rows = await query(`${pages(platformNamespace, host)} | stats count_uniq(request.client_ip) as n`, { days: 7 })
      return rows ? Number(rows[0]?.n ?? 0) : null
    },
  }
}

export type Logs = ReturnType<typeof createLogs>
