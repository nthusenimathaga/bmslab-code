import { describe, expect, it } from 'vitest'
import type { Spec } from './api'
import { readFinal, taskPrompt } from './prompts'

const spec = (task: Spec['task'], more: Partial<Spec> = {}): Spec => ({
  runId: 'r',
  mode: 'build',
  model: 'm',
  app: { id: 'a', name: 'Lerato "Bookings"' },
  theme: null,
  task,
  context: {},
  sessionId: null,
  resume: null,
  budgetUsd: 1,
  sessionSpentUsd: 0,
  brief: { goal: 'Clients book online' },
  plan: [{ title: 'Sign-in', detail: 'SMS code', status: 'done' }],
  versions: [{ n: 1, label: 'Sign-in' }],
  hasCode: true,
  currentSchemaSql: null,
  databaseUrl: null,
  ...more,
})

describe('the task a builder is given', () => {
  it('opens with a line code can read, and carries the brief, plan and versions', () => {
    const prompt = taskPrompt(spec({ kind: 'step', key: 'booking-page', title: 'Booking page', detail: 'Clients book', recipe: 'booking-page', n: 2, of: 5 }), '/app')
    expect(prompt.split('\n')[0]).toBe('<task kind="step" title="Booking page" recipe="booking-page" n="2" of="5" cwd="/app">')
    expect(prompt).toContain('Build step 2 of 5 of the plan: Booking page. Clients book')
    expect(prompt).toContain('"goal": "Clients book online"')
    expect(prompt).toContain('1. Sign-in (done): SMS code')
    expect(prompt).toContain('v1: Sign-in')
  })

  it('says what the owner pointed at and attached', () => {
    const prompt = taskPrompt(
      spec(
        { kind: 'change', text: 'Make this "bigger"' },
        { context: { selection: { component: 'Button', text: 'Book now', source: 'apps/web/src/pages/Home.tsx:12' }, attachment: { key: 'k', name: 'sign.jpg', type: 'image/jpeg' } } },
      ),
      '/app',
    )
    expect(prompt.split('\n')[0]).toBe('<task kind="change" title="Make this ’bigger’" cwd="/app">')
    expect(prompt).toContain('Button “Book now” (apps/web/src/pages/Home.tsx:12)')
    expect(prompt).toContain('sign.jpg')
  })
})

describe('the builder’s last message', () => {
  it('is split into what the owner reads and the version’s name', () => {
    expect(readFinal('Clients can now pick a time.\n\nLabel: Time picker', 'Booking page')).toEqual({ summary: 'Clients can now pick a time.', label: 'Time picker' })
    expect(readFinal('Done.\nLabel: **“Colours”**', 'x')).toEqual({ summary: 'Done.', label: 'Colours' })
  })

  it('falls back to the task’s own name', () => {
    expect(readFinal('All done.', 'Booking page')).toEqual({ summary: 'All done.', label: 'Booking page' })
    expect(readFinal('', 'Booking page')).toEqual({ summary: 'Booking page is done.', label: 'Booking page' })
  })
})
