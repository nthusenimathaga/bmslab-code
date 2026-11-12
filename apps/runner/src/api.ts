import type { GateReport } from '@bms/gates'

/**
 * The platform's run API, as this one sandbox may use it. The token belongs to this run and
 * stops working when the run leaves the sandbox.
 */

export type Task =
  | { kind: 'step'; key: string; title: string; detail: string; recipe: string | null; n: number; of: number }
  | { kind: 'change' | 'question'; text: string }
  | { kind: 'restore'; version: number; commit: string; label: string }
  | { kind: 'design'; label: string }

export type Spec = {
  runId: string
  mode: 'build' | 'plan'
  model: string
  /** A stronger model for the attempt after one that failed its checks. */
  escalationModel?: string
  app: { id: string; name: string }
  /** The look the app should have. manifest.json's theme is set to it before any work starts. */
  theme: Record<string, unknown> | null
  task: Task
  context: {
    attachment?: { key: string; name: string; type: string }
    selection?: { component: string; text: string; source: string }
  }
  sessionId: string | null
  resume: { kind: 'answer'; toolUseId: string; answers: Record<string, string> } | { kind: 'budget'; choice: 'approve' | 'simple' } | null
  budgetUsd: number
  /** What this session has already cost. The agent's own total includes it, so it is taken off. */
  sessionSpentUsd: number
  brief: Record<string, unknown> | null
  plan: { title: string; detail: string; status: string }[]
  versions: { n: number; label: string }[]
  hasCode: boolean
  currentSchemaSql: string | null
  databaseUrl: string | null
}

export type Asked = { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect?: boolean }

export type Outcome = { sessionId: string | null; costUsd: number } & (
  | { kind: 'asked'; toolUseId: string; asked: Asked[] }
  | { kind: 'overran' }
  | { kind: 'finished'; summary: string; label: string; gates: GateReport[]; commit: string | null }
  | { kind: 'failed'; summary: string; gates: GateReport[] }
)

/** An outcome before the runner adds what it always adds: the session and what it cost. */
export type OutcomeBody = Outcome extends infer O ? (O extends unknown ? Omit<O, 'sessionId' | 'costUsd'> : never) : never

export type Progress =
  | { type: 'activity'; data: { text: string } }
  | { type: 'checks'; data: { attempt: number } }
  | { type: 'gate'; data: { id: number; name: string; ok: boolean } }

export function createRunApi(baseUrl: string, token: string) {
  async function call(method: string, path: string, body?: Buffer | object): Promise<Response> {
    const raw = Buffer.isBuffer(body)
    const res = await fetch(`${baseUrl}/run/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': raw ? 'application/octet-stream' : 'application/json' }) },
      body: body ? (raw ? new Uint8Array(body) : JSON.stringify(body)) : undefined,
    })
    if (!res.ok && res.status !== 404) throw new Error(`Run API ${method} ${path} answered ${res.status}: ${(await res.text()).slice(0, 500)}`)
    return res
  }

  return {
    spec: async () => (await (await call('GET', '/spec')).json()) as Spec,
    /** The app's code as a git bundle, or null when nothing has been built yet. */
    async code(): Promise<Buffer | null> {
      const res = await call('GET', '/code')
      return res.status === 200 ? Buffer.from(await res.arrayBuffer()) : null
    },
    putCode: (bundle: Buffer) => call('PUT', '/code', bundle),
    putBundle: (bundle: Buffer) => call('PUT', '/bundle', bundle),
    /** Progress is worth showing but never worth failing a build over. */
    event: (event: Progress) => call('POST', '/events', event).catch((err: unknown) => console.error(err)),
    async attachment(): Promise<Buffer | null> {
      const res = await call('GET', '/attachment')
      return res.status === 200 ? Buffer.from(await res.arrayBuffer()) : null
    },
    appendTranscript: (key: { sessionId: string; subpath: string }, entries: unknown[]) => call('POST', '/transcript', { ...key, entries }),
    async loadTranscript(key: { sessionId: string; subpath: string }): Promise<unknown[] | null> {
      const res = await call('GET', `/transcript?${new URLSearchParams(key)}`)
      return res.status === 200 ? ((await res.json()) as { entries: unknown[] }).entries : null
    },
    outcome: (outcome: Outcome) => call('POST', '/outcome', outcome),
  }
}

export type RunApi = ReturnType<typeof createRunApi>
