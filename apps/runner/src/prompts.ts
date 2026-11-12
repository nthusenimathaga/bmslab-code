import type { Spec } from './api'
import type { GateReport } from '@bms/gates'

/**
 * What the builder is told. Each task opens with a <task …> line that says, in a form code can
 * read, what kind of work it is; the rest is written for the model.
 */

const attrs = (values: Record<string, string | number | null | undefined>) =>
  Object.entries(values)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([name, value]) => `${name}="${String(value).replace(/"/g, '’')}"`)
    .join(' ')

const rules = `You are the builder at BMS Lab. You build and change one business app for a South African small business, inside a fixed app template. The owner is not technical and never sees code.

How you work:
- Read the skill "platform-rules" before your first change. The other skills set the bar for security, reliability and testing; how to meet it is yours to work out from the code in front of you.
- You may write only under apps/web/, apps/server/, packages/schema/, packages/shared/ and tests/. Everything else is locked. manifest.json changes only through the set_manifest tool.
- Screens are composed from the @app/ui kit and nothing else: no raw form controls, no inline styles, no new primitive components.
- Reach email, SMS, sign-in, storage and payments only through @bmslab/sdk.
- Before each group of changes, say in one short plain sentence what you are adding, such as "Adding the time picker." The owner sees these lines as you work.
- When the brief does not answer something and a wrong guess would mean rework, ask the owner with AskUserQuestion: one question, about their business, in plain words, with two to four choices. Never ask about code. Ask on its own, not together with other tool calls.
- When you think you are done, call run_checks and fix whatever fails. The same checks decide whether your work becomes a version.
- When you write to the owner, call their brief the "app summary", the plan their "build steps", the copy customers use "Online" (never Live) and putting it in front of customers "publishing" it (never deploy).
- Finish with a short note for the owner, in simple Markdown they can scan: one plain sentence, then two to four short bullet points of what they can now do in the app, with screen and button names in **bold**. No code terms, no file names, no headings. Then a last line "Label: " followed by a two-to-four word name for this version.`

const planRules = `You are the builder at BMS Lab, in Plan mode. You answer the owner's questions about their app, its plan and its Test data. You change nothing: you can read the app's code and, when the app has been built, run SELECT queries on its Test database with the query tool. The owner is not technical and never sees code. When you write to the owner, call their brief the "app summary", the plan their "build steps", the copy customers use "Online" (never Live) and putting it in front of customers "publishing" it (never deploy). Answer in plain words, briefly: short paragraphs, and short bullet points when listing things, with screen and button names in **bold**. No code terms or file names. If they ask for a change, say what it would involve and that they can switch to Build to have it made.`

export const systemPrompt = (spec: Spec) => (spec.mode === 'plan' ? planRules : rules)

function memory(spec: Spec): string {
  const plan = spec.plan.map((step, i) => `${i + 1}. ${step.title} (${step.status}): ${step.detail}`).join('\n')
  const versions = spec.versions.map((v) => `v${v.n}: ${v.label}`).join('\n')
  return [
    `<app name="${spec.app.name.replace(/"/g, '’')}">`,
    spec.brief && `<brief>\n${JSON.stringify(spec.brief, null, 2)}\n</brief>`,
    plan && `<plan>\n${plan}\n</plan>`,
    versions && `<versions_so_far>\n${versions}\n</versions_so_far>`,
    '</app>',
  ]
    .filter(Boolean)
    .join('\n')
}

/** The first message of a run. */
export function taskPrompt(spec: Spec, cwd: string): string {
  const { task } = spec
  if (task.kind === 'restore' || task.kind === 'design') throw new Error('Restoring a version or a new look needs no builder')
  const pointed = spec.context.selection
    ? `\nThe owner pointed at this in the preview: ${spec.context.selection.component} “${spec.context.selection.text}” (${spec.context.selection.source}).`
    : ''
  const attached = spec.context.attachment ? `\nThe owner attached a file: ${spec.context.attachment.name}.` : ''

  if (task.kind === 'step') {
    return `<task ${attrs({ kind: 'step', title: task.title, recipe: task.recipe, n: task.n, of: task.of, cwd })}>
Build step ${task.n} of ${task.of} of the plan: ${task.title}. ${task.detail}
Build only this step. Steps marked done are already in the code; later steps will be built after this one.
</task>

${memory(spec)}`
  }
  return `<task ${attrs({ kind: task.kind, title: task.text.slice(0, 80), cwd })}>
${task.kind === 'question' ? 'The owner asks' : 'The owner asks for this change'}: ${task.text}${pointed}${attached}
</task>

${memory(spec)}`
}

const failing = (gates: GateReport[]) => {
  const gate = gates.find((g) => !g.ok)
  return gate ? `Check ${gate.id}, ${gate.name}, failed:\n\n${gate.detail.slice(0, 12_000)}` : 'The checks failed.'
}

/** After the checks fail once: one more try, in the same conversation. */
export const fixPrompt = (title: string, cwd: string, gates: GateReport[]) => `<task ${attrs({ kind: 'fix', title, cwd })}>
Your work did not pass the checks, so it is not a version yet. ${failing(gates)}

Fix the cause, run the checks again, then finish as before.
</task>`

/** After they fail twice: say why, for the owner. */
export const explainPrompt = (title: string, cwd: string, gates: GateReport[]) => `<task ${attrs({ kind: 'explain', title, cwd })}>
The checks failed a second time, so this stops here and the owner's last working version stays in place. ${failing(gates)}

Change nothing. In two or three plain sentences for the owner, with no code terms, say what did not work and the most likely cause.
</task>`

/** When the owner chose "Keep it simple" for a step that ran out of credits. */
export const simplePrompt = (title: string, cwd: string) => `<task ${attrs({ kind: 'simplify', title, cwd })}>
This step has used its credits. The owner chose to keep it simple: drop whatever is not finished and not essential, leave the step working with what is there, run the checks and finish as before.
</task>`

/** When the owner approved more credits. */
export const continuePrompt = (title: string, cwd: string) => `<task ${attrs({ kind: 'continue', title, cwd })}>
The owner approved more credits for this step. Carry on from where you stopped and finish as planned.
</task>`

/** Split the builder's last message into what the owner reads and the version's name. */
export function readFinal(text: string, fallback: string): { summary: string; label: string } {
  const match = /\n?^Label:\s*(.+)\s*$/m.exec(text)
  const label = (match?.[1] ?? fallback).replace(/[“”"*`]/g, '').trim().slice(0, 60) || fallback
  const summary = (match ? text.replace(match[0], '') : text).trim()
  return { summary: summary || `${fallback} is done.`, label }
}
