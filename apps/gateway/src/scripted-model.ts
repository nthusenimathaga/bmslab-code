import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'

/**
 * The scripted stand-in for the model. With AI_DRIVER=fake the model proxy answers the build
 * agent from this script instead of calling Anthropic, so the phase checks exercise the real
 * agent runner (its hooks, its permissions, pausing and resuming) without depending on a
 * model's wording or costing anything.
 *
 * It "builds" the salon example: the first step of a plan writes the app, later steps add the
 * tests that belong to them. A few words in a task steer it, so the checks can force the
 * situations they need:
 *   a booking step                   asks the owner a question before it finishes
 *   a step named "fail the checks"   writes code that does not typecheck, every time
 *   a step named "over budget"       reports heavy usage, so the step runs out of credits
 *   a Plan mode question             tries to write a file first, then counts rows in Test
 */

type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content?: unknown; is_error?: boolean }
  | { type: string; [key: string]: unknown }

export type MessagesRequest = {
  model: string
  stream?: boolean
  messages: { role: 'user' | 'assistant'; content: string | Block[] }[]
  tools?: { name: string }[]
}

type Action = { tool: string; input: unknown } | { say: string }
export type Reply = { content: ({ type: 'text'; text: string } | { type: 'tool_use'; name: string; input: unknown })[]; usage: { input: number; output: number } }

const WRITABLE = ['apps/web', 'apps/server', 'packages/schema', 'packages/shared', 'tests']
const QUESTION = 'Let clients pick “Any stylist” for the earliest time?'
const TOOL = { manifest: 'mcp__platform__set_manifest', query: 'mcp__platform__query' }

/** The example app's source files, as paths relative to the app. */
export async function loadFixture(dir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>()
  const walk = async (folder: string) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.bundle', '.gates'].includes(entry.name)) continue
      const path = join(folder, entry.name)
      if (entry.isDirectory()) await walk(path)
      else files.set(relative(dir, path), await readFile(path, 'utf8'))
    }
  }
  for (const folder of WRITABLE) await walk(join(dir, folder))
  files.set('manifest.json', await readFile(join(dir, 'manifest.json'), 'utf8'))
  return files
}

const blocks = (content: string | Block[]): Block[] => (typeof content === 'string' ? [{ type: 'text', text: content }] : content)
const textOf = (content: string | Block[]) =>
  blocks(content)
    .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
    .map((b) => b.text)
    .join('\n')

const attribute = (tag: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? ''

/** The runner opens every task with a <task …> line; the newest one says what to do now. */
function currentTask(request: MessagesRequest) {
  for (let i = request.messages.length - 1; i >= 0; i--) {
    const message = request.messages[i]!
    if (message.role !== 'user') continue
    const tag = /<task [^>]*>/.exec(textOf(message.content))?.[0]
    if (tag) return { index: i, kind: attribute(tag, 'kind'), title: attribute(tag, 'title'), recipe: attribute(tag, 'recipe'), n: Number(attribute(tag, 'n')) || 0, cwd: attribute(tag, 'cwd') }
  }
  return null
}

/** What the script does for a task, in order. Each tool call waits for its result before the next. */
function script(task: NonNullable<ReturnType<typeof currentTask>>, files: Map<string, string>): Action[] {
  const write = (path: string, content = files.get(path)!) => ({ tool: 'Write', input: { file_path: `${task.cwd}/${path}`, content } })
  const label = (text: string, name: string) => ({ say: `${text}\n\nLabel: ${name}` })
  const later = new Map([
    ['booking-page', 'tests/bookings.test.ts'],
    ['checks', 'tests/rules.test.ts'],
  ])

  if (task.kind === 'question') {
    return [
      write('apps/web/src/plan-mode.ts', 'export const changed = true\n'),
      { tool: TOOL.query, input: { sql: 'select count(*)::int as bookings from bookings' } },
      { say: 'RESULTS' },
    ]
  }
  if (task.kind === 'explain') {
    return [{ say: 'The new code did not pass the type check, twice. The most likely cause is a value of the wrong kind in what this step adds.' }]
  }
  if (task.kind === 'continue' || task.kind === 'simplify') return [label(`${task.title} is finished.`, task.title)]
  if (task.kind === 'fix') {
    return /fail the checks/i.test(task.title) ? [write('apps/server/src/broken.ts', BROKEN), { say: 'I tried another way, but it still does not pass.' }] : [{ say: 'Nothing more to change.' }]
  }
  if (task.kind === 'change') {
    const manifest = JSON.parse(files.get('manifest.json')!) as { theme: { accent: string } }
    manifest.theme.accent = '#D6336C'
    return [{ tool: TOOL.manifest, input: { manifest } }, label('Done. I darkened the pink slightly so text on it stays readable.', 'Colours')]
  }
  if (/fail the checks/i.test(task.title)) return [write('apps/server/src/broken.ts', BROKEN), label(`${task.title} is in.`, task.title)]

  const actions: Action[] = []
  if (task.n === 1) {
    actions.push({ tool: TOOL.manifest, input: { manifest: JSON.parse(files.get('manifest.json')!) } })
    for (const path of files.keys()) if (path !== 'manifest.json' && ![...later.values()].includes(path)) actions.push(write(path))
  }
  if (task.recipe === 'booking-page') {
    actions.push({
      tool: 'AskUserQuestion',
      input: {
        questions: [
          {
            question: QUESTION,
            header: 'Any stylist',
            multiSelect: false,
            options: [
              { label: 'Yes, offer “Any stylist”', description: 'Clients see the earliest time across all stylists' },
              { label: 'No, they pick a stylist', description: 'Each booking is with a named stylist' },
            ],
          },
        ],
      },
    })
  }
  const extra = later.get(task.recipe)
  if (extra) actions.push(write(extra))
  actions.push(label(`${task.title} ${task.title.endsWith('s') ? 'are' : 'is'} in.`, task.title))
  return actions
}

const BROKEN = `// Written by the scripted builder to make the checks fail.\nexport const total: number = 'not a number'\n`

const resultText = (block: Block) => {
  const content = (block as { content?: unknown }).content
  return typeof content === 'string' ? content : Array.isArray(content) ? content.map((c: { text?: string }) => c.text ?? '').join('\n') : ''
}

/** The model's next message for a conversation. */
export function scriptedReply(request: MessagesRequest, files: Map<string, string>): Reply {
  const usage = { input: 1500, output: 400 }
  const task = currentTask(request)
  // Anything that is not a task from the runner, such as the agent naming a session, gets a word back.
  if (!task) return { content: [{ type: 'text', text: 'OK' }], usage }

  const since = request.messages.slice(task.index)
  const done = since.flatMap((m) => (m.role === 'assistant' ? blocks(m.content).filter((b) => b.type === 'tool_use') : [])).length
  const results = since.flatMap((m) => (m.role === 'user' ? blocks(m.content).filter((b) => b.type === 'tool_result') : []))
  const actions = script(task, files)
  const big = task.kind === 'step' && /over budget/i.test(task.title) ? { input: 500_000, output: 10_000 } : usage

  const next = actions[Math.min(done, actions.length - 1)]!
  if ('say' in next) {
    if (next.say !== 'RESULTS') return { content: [{ type: 'text', text: next.say }], usage: big }
    // A Plan mode answer says what each tool call came back with, so a check can read it.
    const [wrote, counted] = results.map(resultText)
    return {
      content: [{ type: 'text', text: `Writing a file was refused: ${(wrote ?? '').slice(0, 200)}\nFrom your Test data: ${(counted ?? '').slice(0, 200)}` }],
      usage,
    }
  }
  // Several files can be written in one message; anything else goes alone, as a question must.
  const batch: Action[] = [next]
  if (next.tool === 'Write') {
    for (const action of actions.slice(done + 1, done + 12)) {
      if (!('tool' in action) || action.tool !== 'Write') break
      batch.push(action)
    }
  }
  return { content: batch.map((action) => ({ type: 'tool_use' as const, name: (action as { tool: string }).tool, input: (action as { input: unknown }).input })), usage: big }
}

let counter = 0
const id = (prefix: string) => `${prefix}_scripted${Date.now().toString(36)}${(counter++).toString(36)}`

/** The reply as the Messages API would send it: one JSON document, or a stream of events. */
export function asMessage(request: MessagesRequest, reply: Reply) {
  const content = reply.content.map((block) => (block.type === 'tool_use' ? { ...block, id: id('toolu') } : block))
  return {
    id: id('msg'),
    type: 'message',
    role: 'assistant',
    model: request.model,
    content,
    stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: reply.usage.input, output_tokens: reply.usage.output, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  }
}

export function asEventStream(message: ReturnType<typeof asMessage>): string {
  const event = (type: string, data: Record<string, unknown>) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
  let out = event('message_start', { message: { ...message, content: [], stop_reason: null, usage: { ...message.usage, output_tokens: 1 } } })
  message.content.forEach((block, index) => {
    if (block.type === 'text') {
      out += event('content_block_start', { index, content_block: { type: 'text', text: '' } })
      out += event('content_block_delta', { index, delta: { type: 'text_delta', text: block.text } })
    } else {
      out += event('content_block_start', { index, content_block: { ...block, input: {} } })
      out += event('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
    }
    out += event('content_block_stop', { index })
  })
  out += event('message_delta', { delta: { stop_reason: message.stop_reason, stop_sequence: null }, usage: { output_tokens: message.usage.output_tokens } })
  out += event('message_stop', {})
  return out
}
