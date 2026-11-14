/**
 * What the studio's workspace screen and the API say to each other about building an app:
 * chats, runs, questions, versions and the events a run sends while it works.
 * Nothing here touches Node, so the studio's pages use the same types as the API.
 */

export type RunMode = 'build' | 'plan'
export type RunState = 'queued' | 'running' | 'waiting' | 'paused' | 'done' | 'failed'

/** Where an app is, as the apps list says it. */
export type AppStatus =
  | 'draft' // brief or plan not finished
  | 'queued' // approved, waiting for a sandbox
  | 'building'
  | 'waiting' // the builder asked a question
  | 'paused' // a step is bigger than planned
  | 'attention' // a step failed its checks twice
  | 'ready' // built; nothing running
  | 'review' // submitted; someone at BMS is looking
  | 'live' // published

export const appStatusLabel: Record<AppStatus, string> = {
  draft: 'Draft',
  queued: 'Starting soon',
  building: 'Building…',
  waiting: 'Needs your answer',
  paused: 'Needs your decision',
  attention: 'Needs attention',
  ready: 'In Test',
  review: 'Being checked',
  live: 'Online',
}

export type Attachment = { key: string; name: string; type: string }

/** An element the owner picked in the preview with Select. */
export type Selection = {
  /** The kit component, such as Button. */
  component: string
  /** The words on it, shortened. */
  text: string
  /** Where it is written: file and line, such as apps/web/src/pages/Book.tsx:42. */
  source: string
}

export type AskedQuestion = {
  question: string
  header?: string
  options: { label: string; description?: string }[]
  multiSelect?: boolean
}

type MessageBase = { id: string; at: string }

/** One entry in a chat, oldest first. */
export type ChatMessage = MessageBase &
  (
    | { role: 'user'; kind: 'text'; text: string; mode: RunMode; attachment?: Attachment; selection?: Selection }
    | {
        role: 'assistant'
        kind: 'text'
        text: string
        /** How long the builder worked before saying this, in milliseconds. */
        workedMs?: number
        /** Answered in Plan mode from Test data: nothing was changed. */
        readOnly?: boolean
      }
    | {
        role: 'assistant'
        kind: 'version'
        version: number
        label: string
        checks: number
        /** True for the newest version, which Undo takes back. */
        latest: boolean
      }
    | {
        role: 'assistant'
        kind: 'question'
        questionId: string
        asked: AskedQuestion[]
        /** Question text to the answer given; null until the owner answers. */
        answers: Record<string, string> | null
      }
    | {
        role: 'assistant'
        kind: 'failed'
        runId: string
        /** "Deposits didn't pass its checks" */
        title: string
        /** What happened and the most likely cause, in the builder's words. */
        text: string
        /** False once the owner has pressed Try again. */
        open: boolean
        /** True when what the builder did counts toward building: the owner stopped it part way. */
        counted: boolean
      }
    | {
        role: 'assistant'
        kind: 'overrun'
        runId: string
        title: string
        text: string
        planned: number
        used: number
        /** Roughly how much more finishing as planned would take, in the builder's own units. */
        needs: number
        /** Paused at a building limit rather than for being bigger than planned: the owner carries on or stops. */
        limit: boolean
        /** What the owner chose; null until they do. */
        choice: 'approve' | 'simple' | 'stop' | null
      }
  )

/** A run as the chat shows it while it is not finished. */
export type RunView = {
  id: string
  chatId: string
  mode: RunMode
  status: RunState
  /** What it is working on: a step's title, or the start of the owner's request. */
  title: string
  /** Runs ahead of it, when queued. */
  ahead: number
  /** The newest plain-language line from the builder, such as "Adding the time picker…". */
  activity: string | null
  startedAt: string | null
}

export type ChatSummary = { id: string; title: string; updatedAt: string; state: 'idle' | RunState }

export type PlanProgress = {
  done: number
  total: number
  /** The step being built now, or the one that stopped. */
  current: { key: string; title: string } | null
  /** True when the current step failed or is waiting on the owner. */
  stopped: boolean
  steps: { key: string; title: string; status: 'pending' | 'building' | 'done' | 'failed' }[]
}

export type WorkspaceView = {
  app: { id: string; name: string; slug: string; canEdit: boolean; status: AppStatus }
  /** Where the Test version is served, such as https://salon.preview.apps.localhost. */
  previewUrl: string
  /** Opens the Test version, which is private, for this person's browser. Goes in the address as ?t=. */
  previewPass: string
  /** The Test version now running; null until the first step passes. */
  version: number | null
  /** Whether this person last looked at Test or Live. */
  env: 'test' | 'live'
  /**
   * The published app: where it is served, the version it runs (null until something is
   * published), the version Roll back would return to, and the release that is under way.
   */
  live: { url: string; version: number | null; paused: boolean; previous: number | null; release: 'review' | 'rolling' | null }
  plan: PlanProgress | null
  chats: ChatSummary[]
  /** The app's unfinished run, in whichever chat it belongs to. */
  run: RunView | null
}

export type ChatView = { id: string; title: string; messages: ChatMessage[] }

export type VersionSummary = {
  n: number
  label: string
  madeBy: 'builder' | 'owner'
  checks: number
  at: string
  current: boolean
  /** The version Live runs now. */
  live: boolean
}

/** One check of a run, for "See details". */
export type GateResult = { id: number; name: string; ok: boolean; detail: string; ms: number }
export type RunDetails = { id: string; title: string; status: RunState; summary: string | null; gates: GateResult[] }

/**
 * What a run reports while it works. The studio receives these over server-sent events and
 * mostly uses them as a nudge to read the chat again; `activity` is shown as it arrives.
 */
export type RunEvent = { id: number; runId: string; at: string } & (
  | { type: 'queued'; data: { ahead: number } }
  | { type: 'started'; data: { title: string } }
  | { type: 'activity'; data: { text: string } }
  | { type: 'checks'; data: { attempt: number } }
  | { type: 'gate'; data: { id: number; name: string; ok: boolean } }
  | { type: 'version'; data: { version: number; label: string } }
  | { type: 'question'; data: Record<string, never> }
  | { type: 'paused'; data: Record<string, never> }
  | { type: 'failed'; data: Record<string, never> }
  | { type: 'done'; data: Record<string, never> }
)

/** The widths the preview can be shown at. */
export const deviceWidths = { desktop: null, tablet: 820, phone: 390 } as const
export type Device = keyof typeof deviceWidths

/**
 * Messages between the studio and the inspector script in a Test preview, sent with postMessage
 * and checked for origin on both sides.
 */
export type InspectorMessage =
  | { bms: 'path'; path: string }
  | { bms: 'selected'; selection: Selection }
  | { bms: 'select'; on: boolean }
