import { tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import {
  query,
  type HookCallback,
  type McpSdkServerConfigWithInstance,
  type Options,
  type SDKUserMessage,
  type SessionStore,
  type SessionStoreEntry,
} from '@anthropic-ai/claude-agent-sdk'
import type { Asked, RunApi } from './api'
import { readProblem, shellProblem, writeProblem } from './guards'

/**
 * The builder itself: the Claude Agent SDK, set up so that code decides what it may do.
 * A hook checks every tool call before it runs; deny rules take the tools away that a mode
 * must not have; the last word, when nothing else has decided, is no.
 */

export type AgentResult = {
  sessionId: string | null
  /** What the session has cost in all, by the agent's own count. */
  sessionCostUsd: number
} & (
  | { kind: 'done'; text: string }
  /** The builder asked the owner something. The turn ended with the question still pending. */
  | { kind: 'asked'; toolUseId: string; asked: Asked[] }
  | { kind: 'overran' }
  | { kind: 'error'; message: string }
)

export type AgentInput = {
  appDir: string
  mode: 'build' | 'plan'
  model: string
  system: string
  /** What to say. Null carries on a session that stopped at a question. */
  prompt: string | null
  /** A photo or PDF from the owner, sent with the prompt. */
  attachment?: { type: string; data: Buffer } | null
  sessionId: string | null
  /** The owner's answer to a question the session is waiting on. */
  answer?: { toolUseId: string; answers: Record<string, string> } | null
  budgetUsd: number
  tools: McpSdkServerConfigWithInstance
  /** Where the model is reached, and the token that proves which run is asking. */
  modelUrl: string
  token: string
  api: RunApi
}

const decide = (permissionDecision: 'allow' | 'deny' | 'defer', reason?: string, updatedInput?: Record<string, unknown>) => ({
  hookSpecificOutput: { hookEventName: 'PreToolUse' as const, permissionDecision, permissionDecisionReason: reason, ...(updatedInput && { updatedInput }) },
})

/**
 * The check every tool call passes first. Deny rules still apply after an "allow" here, so
 * in Plan mode the writing tools stay gone whatever this says.
 */
export function guard(input: Pick<AgentInput, 'appDir' | 'mode' | 'answer'>): HookCallback {
  return async (event) => {
    if (event.hook_event_name !== 'PreToolUse') return {}
    const args = (event.tool_input ?? {}) as Record<string, unknown>
    const refuse = (problem: string | null) => (problem ? decide('deny', problem) : decide('allow'))
    switch (event.tool_name) {
      case 'Read':
        return refuse(readProblem(input.appDir, args.file_path as string | undefined))
      case 'Glob':
      case 'Grep':
        return refuse(readProblem(input.appDir, args.path as string | undefined))
      case 'Skill':
        return decide('allow')
      case 'Write':
      case 'Edit':
        if (input.mode === 'plan') return decide('deny', 'Plan mode changes nothing.')
        return refuse(writeProblem(input.appDir, String(args.file_path ?? '')))
      case 'Bash':
        if (input.mode === 'plan') return decide('deny', 'Plan mode changes nothing.')
        return refuse(shellProblem(String(args.command ?? '')))
      case 'AskUserQuestion':
        // Nobody is at this sandbox to answer. End the turn with the question pending; the
        // answer arrives in a later sandbox, which passes it in here.
        if (input.answer?.toolUseId === event.tool_use_id) return decide('allow', undefined, { questions: args.questions, answers: input.answer.answers })
        return decide('defer')
      default:
        return event.tool_name.startsWith('mcp__platform__') ? decide('allow') : decide('deny', 'That tool is not available here.')
    }
  }
}

/** Session transcripts live on the machine that ran them, so each batch is mirrored to the platform. */
const sessionStore = (api: RunApi): SessionStore => ({
  append: async (key, entries) => {
    await api.appendTranscript({ sessionId: key.sessionId, subpath: key.subpath ?? '' }, entries)
  },
  load: async (key) => (await api.loadTranscript({ sessionId: key.sessionId, subpath: key.subpath ?? '' })) as SessionStoreEntry[] | null,
})

/** A plain line about what the builder is doing, for the owner watching. */
function activityOf(appDir: string, block: { type: string; text?: string; name?: string; input?: unknown }): string | null {
  if (block.type === 'text') {
    const line = block.text?.trim().split('\n')[0]?.trim() ?? ''
    return line && !line.startsWith('Label:') ? (line.length > 140 ? `${line.slice(0, 137)}…` : line) : null
  }
  if (block.type !== 'tool_use') return null
  const args = (block.input ?? {}) as { file_path?: string; command?: string }
  switch (block.name) {
    case 'Write':
    case 'Edit':
      return args.file_path ? `Writing ${relative(appDir, args.file_path).startsWith('..') ? basename(args.file_path) : relative(appDir, args.file_path)}…` : null
    case 'Bash':
      return /^pnpm (\S+ \S+ )?(install|add|remove)/.test(args.command ?? '') ? 'Installing packages…' : null
    case 'mcp__platform__run_checks':
      return 'Running the checks…'
    case 'mcp__platform__set_manifest':
      return 'Updating the app’s settings…'
    case 'mcp__platform__query':
      return 'Looking at your Test data…'
    case 'Skill':
      return 'Looking up how to build this…'
    default:
      return null
  }
}

const imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

async function* say(prompt: string, attachment: AgentInput['attachment']): AsyncGenerator<SDKUserMessage> {
  const content: unknown[] = []
  if (attachment) {
    const source = { type: 'base64', media_type: attachment.type, data: attachment.data.toString('base64') }
    if (attachment.type === 'application/pdf') content.push({ type: 'document', source })
    else if (imageTypes.includes(attachment.type)) content.push({ type: 'image', source })
  }
  content.push({ type: 'text', text: prompt })
  yield { type: 'user', message: { role: 'user', content }, parent_tool_use_id: null } as SDKUserMessage
}

export async function runAgent(input: AgentInput): Promise<AgentResult> {
  const build = input.mode === 'build'
  const options: Options = {
    cwd: input.appDir,
    model: input.model,
    systemPrompt: { type: 'preset', preset: 'claude_code', append: input.system },
    // Project settings only: that is where the skills are. Nothing from a user's own machine.
    settingSources: ['project'],
    skills: 'all',
    tools: build ? ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash', 'AskUserQuestion', 'Skill'] : ['Read', 'Glob', 'Grep', 'Skill'],
    // Deny rules hold in every permission mode and whatever a hook says.
    disallowedTools: build ? ['NotebookEdit', 'WebFetch', 'WebSearch', 'Agent', 'Task'] : ['Edit', 'Write', 'Bash', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Agent', 'Task'],
    mcpServers: { platform: input.tools },
    strictMcpConfig: true,
    permissionMode: 'default',
    hooks: { PreToolUse: [{ hooks: [guard(input)] }] },
    // Whatever nothing above has decided is refused. It is also what lets the builder ask a question at all.
    canUseTool: async () => ({ behavior: 'deny', message: 'That is not allowed in this sandbox.' }),
    resume: input.sessionId ?? undefined,
    sessionStore: sessionStore(input.api),
    maxBudgetUsd: input.budgetUsd,
    maxTurns: 200,
    env: {
      ...process.env,
      // The proxy adds the real key; the sandbox only ever holds its own run's token.
      ANTHROPIC_BASE_URL: input.modelUrl,
      ANTHROPIC_API_KEY: input.token,
      // A config folder of its own: nothing from whoever's machine this is reaches the model.
      CLAUDE_CONFIG_DIR: join(tmpdir(), 'claude-config'),
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      DISABLE_AUTOUPDATER: '1',
    },
    stderr: (line) => process.stderr.write(line),
  }

  let sessionId = input.sessionId
  let sessionCostUsd = 0
  let lastActivity = ''
  try {
    // With nothing to say, the session carries on from the tool call it stopped at.
    const prompt = input.prompt === null ? '' : say(input.prompt, input.attachment)
    for await (const message of query({ prompt, options })) {
      if ('session_id' in message && message.session_id) sessionId = message.session_id
      if (message.type === 'assistant' && !message.parent_tool_use_id) {
        for (const block of message.message.content) {
          const text = activityOf(input.appDir, block as { type: string })
          if (text && text !== lastActivity) {
            lastActivity = text
            void input.api.event({ type: 'activity', data: { text } })
          }
        }
      }
      if (message.type !== 'result') continue
      sessionCostUsd = message.total_cost_usd
      if (message.subtype === 'error_max_budget_usd') return { kind: 'overran', sessionId, sessionCostUsd }
      if (message.subtype !== 'success') return { kind: 'error', sessionId, sessionCostUsd, message: `The builder stopped early (${message.subtype}).` }
      if (message.deferred_tool_use) {
        const asked = (message.deferred_tool_use.input as { questions?: Asked[] }).questions ?? []
        return { kind: 'asked', sessionId, sessionCostUsd, toolUseId: message.deferred_tool_use.id, asked }
      }
      if (message.is_error) return { kind: 'error', sessionId, sessionCostUsd, message: message.result || 'The model could not be reached.' }
      return { kind: 'done', sessionId, sessionCostUsd, text: message.result }
    }
    return { kind: 'error', sessionId, sessionCostUsd, message: 'The builder ended without a result.' }
  } catch (err) {
    // A query throws after it has yielded an error result; anything else is a crash.
    return { kind: 'error', sessionId, sessionCostUsd, message: (err as Error).message }
  }
}
