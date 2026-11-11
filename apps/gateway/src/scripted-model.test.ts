import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { asEventStream, asMessage, loadFixture, scriptedReply, type MessagesRequest } from './scripted-model'

let files: Map<string, string>
beforeAll(async () => {
  files = await loadFixture(fileURLToPath(new URL('../../../examples/salon', import.meta.url)))
})

const task = (attrs: string) => ({ role: 'user' as const, content: `<task ${attrs} cwd="/app">\nDo it.\n</task>` })
const ask = (...messages: MessagesRequest['messages']): MessagesRequest => ({ model: 'm', messages })
const names = (reply: ReturnType<typeof scriptedReply>) => reply.content.map((block) => (block.type === 'tool_use' ? block.name : 'text'))
const used = (name: string, id: string) => ({ role: 'assistant' as const, content: [{ type: 'tool_use', id, name, input: {} }] })
const result = (id: string, content: string) => ({ role: 'user' as const, content: [{ type: 'tool_result', tool_use_id: id, content }] })

describe('the scripted model', () => {
  it('starts the first step by setting the manifest, then writes the app', () => {
    const first = task('kind="step" title="Sign-in" recipe="sign-in" n="1" of="5"')
    expect(names(scriptedReply(ask(first), files))).toEqual(['mcp__platform__set_manifest'])
    const next = scriptedReply(ask(first, used('mcp__platform__set_manifest', 'a'), result('a', 'Saved')), files)
    expect(new Set(names(next))).toEqual(new Set(['Write']))
    expect((next.content[0] as { input: { file_path: string } }).input.file_path).toMatch(/^\/app\/apps\//)
  })

  it('asks before the booking page, alone, and carries on once answered', () => {
    const step = task('kind="step" title="Booking page" recipe="booking-page" n="3" of="5"')
    expect(names(scriptedReply(ask(step), files))).toEqual(['AskUserQuestion'])
    const answered = scriptedReply(ask(step, used('AskUserQuestion', 'q'), result('q', 'Yes')), files)
    expect(names(answered)).toEqual(['Write'])
    expect((answered.content[0] as { input: { file_path: string } }).input.file_path).toBe('/app/tests/bookings.test.ts')
  })

  it('follows the newest task in a conversation', () => {
    const reply = scriptedReply(ask(task('kind="step" title="Fail the checks" n="2" of="4"'), used('Write', 'w'), result('w', 'ok'), task('kind="explain" title="Fail the checks"')), files)
    expect(reply.content).toEqual([{ type: 'text', text: expect.stringContaining('twice') }])
  })

  it('answers anything that is not a task with a word', () => {
    expect(scriptedReply(ask({ role: 'user', content: 'Name this session' }), files).content).toEqual([{ type: 'text', text: 'OK' }])
  })

  it('streams a reply the way the Messages API does', () => {
    const request = ask(task('kind="step" title="Booking page" recipe="booking-page" n="3" of="5"'))
    const message = asMessage(request, scriptedReply(request, files))
    expect(message.stop_reason).toBe('tool_use')
    const events = asEventStream(message)
      .split('\n')
      .filter((line) => line.startsWith('event: '))
      .map((line) => line.slice(7))
    expect(events).toEqual(['message_start', 'content_block_start', 'content_block_delta', 'content_block_stop', 'message_delta', 'message_stop'])
  })
})
