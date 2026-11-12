import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import {
  NONE,
  briefFields,
  briefSchema,
  completeBrief,
  missing,
  parseList,
  parseUsers,
  setBriefField,
  type Brief,
  type BriefField,
  type BriefMessage,
  type BriefOption,
  type PaymentProvider,
} from '@bms/shared/brief'
import { z } from 'zod'
import type { ServerConfig } from '../../core/config'
import type { SafetyHit } from './safety'

/**
 * The briefing agent: it talks to the owner the way a product engineer talks to a client, and
 * fills in the brief as it learns. It can do exactly two things, set a brief field and ask a
 * question, and code checks every field it sets.
 *
 * Two drivers. "anthropic" is Claude, and is the product. "fake" asks one fixed question for
 * each thing the brief still needs, so the checks around it never depend on a model's wording.
 */

export type Turn = {
  brief: Brief
  /** The conversation so far, oldest first, without the new message. */
  history: BriefMessage[]
  message: BriefMessage
  /** The owner chose to be asked one question at a time, because they are not sure what they need. */
  guided?: boolean
  /** Reads a file the owner attached. */
  loadAttachment: (key: string) => Promise<Buffer>
}

export interface BriefAgent {
  turn(input: Turn): Promise<{ brief: Brief; reply: BriefMessage }>
  /** A second opinion on whether a brief describes something that needs a licence or is not allowed. */
  classify?(brief: Brief, messages: BriefMessage[]): Promise<SafetyHit | null>
}

export const createBriefAgent = (config: Pick<ServerConfig, 'AI_DRIVER' | 'ANTHROPIC_API_KEY'>): BriefAgent =>
  config.AI_DRIVER === 'anthropic' ? claudeAgent(config.ANTHROPIC_API_KEY!) : scriptedAgent

// ---------------------------------------------------------------------------------------
// The scripted stand-in

type Question = Pick<BriefMessage, 'text' | 'hint' | 'options' | 'multi'>

const questions: Record<string, Question> = {
  goal: { text: 'What should the app do for your business?' },
  users: {
    text: 'Who will use it?',
    multi: true,
    options: [
      { label: 'My customers', description: 'They use it from their own phones' },
      { label: 'My staff', description: 'Each with their own sign-in' },
      { label: 'Just me', description: 'Only the owner signs in' },
    ],
  },
  features: { text: 'What are the main things it must do? List them, separated by commas.' },
  payments: {
    text: 'Must customers pay in the app?',
    hint: 'Payments go straight to your own account.',
    options: [
      { label: 'PayFast', description: 'Cards & Instant EFT' },
      { label: 'Yoco', description: 'Cards (if you have a Yoco machine)' },
      { label: 'Paystack', description: 'Cards & EFT' },
      { label: 'No app payments', description: 'People pay outside the app' },
    ],
  },
  messages: {
    text: 'Must it send SMSes or emails?',
    multi: true,
    options: [
      { label: 'SMS', description: 'SMS updates & reminders' },
      { label: 'Email', description: 'Email receipts & confirmations' },
      { label: 'No messages', description: 'The app sends nothing' },
    ],
  },
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** File the owner's answer under the checklist item the last question was about. */
function fileAnswer(brief: Brief, asks: string, text: string): Brief {
  const next = structuredClone(brief)
  const said = text.trim()
  switch (asks) {
    case 'goal':
      next.goal = said.slice(0, 400)
      break
    case 'users': {
      const picked: Brief['users'] = []
      if (/my customers/i.test(said)) picked.push({ role: 'Customers', does: 'Use the app from their own phones' })
      if (/my staff/i.test(said)) picked.push({ role: 'Staff', does: 'Do their daily work, each with their own sign-in' })
      if (picked.length || /^just me$/i.test(said)) {
        next.users = [...picked, { role: 'Owner', does: 'Sees and manages everything' }]
        break
      }
      const users = parseUsers(said)
        .map((u) => ({ role: u.role.slice(0, 40).trim(), does: u.does.slice(0, 240) }))
        .filter((u) => u.role)
      // A sentence rather than a list of roles is kept whole, as one kind of user.
      const sentence = users.some((u) => u.role.split(/\s+/).length > 4)
      next.users = !users.length || sentence ? [{ role: 'Users', does: said.slice(0, 240) }] : users.slice(0, 8)
      break
    }
    case 'features': {
      const features = parseList(said).map((name) => ({ name: capital(name).slice(0, 60).trim(), detail: name.slice(0, 240) }))
      next.features = features.filter((f) => f.name).slice(0, 14)
      break
    }
    case 'payments': {
      const provider = (['payfast', 'yoco', 'paystack'] as const).find((p) => said.toLowerCase().includes(p))
      next.services.payments = provider ?? ('none' satisfies PaymentProvider)
      break
    }
    case 'messages':
      next.services.sms = /sms|text/i.test(said) ? 'Reminders and updates' : NONE
      next.services.email = /e-?mail/i.test(said) ? 'Receipts and confirmations' : NONE
      break
  }
  return next
}

export const scriptedAgent: BriefAgent = {
  async turn({ brief, history, message }) {
    const asked = history.findLast((m) => m.role === 'assistant')?.asks
    // The first thing the owner says is what they want to build.
    const about = asked ?? (brief.goal ? null : 'goal')
    let next = about ? fileAnswer(brief, about, message.text) : brief
    // Whatever the owner types, the brief that is saved must be a valid one.
    if (!briefSchema.safeParse(next).success) next = brief

    const [todo] = missing(next)
    if (!todo) {
      next = completeBrief(next)
      return { brief: next, reply: { role: 'assistant', text: 'That’s all I need! Check your summary, then create your build steps.' } }
    }
    const q = questions[todo.key] ?? { text: 'Tell me a bit more about what you need.' }
    const text = next === brief && about ? `Sorry, I didn’t catch that.\n\n${q.text}` : q.text
    return { brief: next, reply: { role: 'assistant', ...q, text, asks: todo.key } }
  },
}

// ---------------------------------------------------------------------------------------
// Claude

/**
 * Runs the conversation. Tried side by side on real briefs, Haiku 5.5 asked fewer and more useful
 * questions than Sonnet 5.5 and wrote an equally buildable brief, at a twentieth of the price.
 */
const BRIEFER = 'claude-haiku-5-5'
/** A yes-or-no classification, at volume. */
const CHECKER = 'claude-haiku-5-5'
const MAX_STEPS = 8

const system = `You are the product engineer at BMS Lab, a studio that builds business apps for South African small businesses. You are in a first conversation with a client, the owner of a small business. They have an idea, or only a frustration. Your job is to understand their business well enough to define the right app for them, and to record that definition in the brief as you go. Other people build from the brief, so anything you fail to find out will be guessed at later.

Who you are talking to
The owner knows their business deeply and software hardly at all. They may not know what is possible, what they need, or the words for it. They might run a salon or a spaza shop, or something you have never heard of: an unusual trade, a new kind of service, an idea nobody has built before. Never assume the app is a standard type. Work it out from how their business actually runs.

How to run the conversation
- Start from their world, not from software. Find out what happens today, step by step, and where it hurts: what is slow, what gets forgotten, where money or customers are lost. The app is whatever removes that pain.
- Ask one question at a time, in plain everyday words, using their own terms and concrete examples from their business. Never ask about anything technical (databases, hosting, screens, integrations). Those decisions are yours.
- Every question goes through ask_question. Offer two to four options when you can. Good options are genuinely different ways the business could work, each with a short description of what choosing it means for them, so they can pick without knowing software. Use multi when several can be true at once. They can always type their own answer, so never add an "Other" option.
- Bring expertise. A client often does not know what to ask for, so suggest what businesses like theirs usually need and what they have not thought of (reminders so people turn up, a deposit so no-shows cost less, a record of who paid). Put these as options to choose, never as assumptions.
- Do not ask what you can reasonably infer, and do not ask them to repeat themselves. If an answer is vague, ask a sharper follow-up about that one thing.
- Respect their time. Ask only when the answer changes what gets built, or would cost them money or customers if you guessed wrong. Decide the small things yourself (how long before to send a reminder, what a list shows, the wording of a message) and say what you chose in the summary, where they can change it.
- If people will pay inside the app, ask which of PayFast, Yoco or Paystack they already use or would open an account with. Never pick a provider for them.
- Follow the thread: let each answer decide the next question. Make sure you end up knowing who uses the app and what each of them does in it; the main things it must do, in the order a person would go through them; the business's own rules (prices, limits, deadlines, what happens when something goes wrong); whether money changes hands in the app; and whether it should send people SMS or email, and when.
- Keep the first version small. If they want a lot, help them choose what matters most now and say the rest can come later.
- If they ask for something BMS Lab cannot do, say so plainly and offer the nearest thing it can do.

Recording what you learn
- Each time you learn something, save it with set_brief_field before you ask the next question. Rewrite a list field in full each time you add to it.
- features is the heart of the brief: each thing the app must do, as a short name and one sentence saying exactly what happens, in the order it should be built. Write it so someone who was not in this conversation could build it.
- You decide tables (the things the app keeps track of) yourself from what you have learned. Never ask the owner about them.

The guided path
Some owners choose to be guided because they are not sure what they need. The message tells you when that is so. They should be able to get through the whole conversation by tapping, without having to think up what to build. On this path every question comes with options, and the options are your concrete proposals for how the app could work for a business like theirs, so that choosing is easy and nothing has to be invented by them. Decide more yourself, ask only what truly changes what gets built, and aim for five to eight questions.

The business details
The brief starts with the business's name, type and town from the owner's account. The idea they bring may be for that business, a side business, or something entirely new, so never remark on a mismatch and never ask them to correct those details. Brief the app they describe.

When to stop
The message you receive ends with the current brief and what is still missing from the minimum. The minimum is not the goal: keep going while there is something you do not know that would change what gets built. Most conversations need six to ten questions. When you are confident, set a short appName, set a summary of two or three sentences in plain words that says what each kind of user will be able to do, then tell the owner in a sentence or two what you will build and that they can check their app summary, then create their build steps. After that, only ask more if they want changes.

Words to use with the owner
The owner sees the brief as their "app summary" and the build plan as their "build steps". The copy customers use is "Online" and the private practice copy is "Test"; putting an app in front of customers is "publishing" it. Use these words, and never say brief, deploy, Live or environment to them.

What BMS Lab apps can do
Web apps that work on phones and computers. Sign-in by SMS code or by email and password. The business's own data, with file and photo uploads. Email and SMS to people who agreed to receive them; there is no WhatsApp sending. Payments through the owner's own PayFast, Yoco or Paystack account, taken to that account directly. They cannot be native app-store apps, cannot work offline, and BMS Lab never holds the business's money.

Field formats
- users: one line per kind of user, as "Role: what they do in the app".
- features and rules: one line each, as "Short name: one sentence". For rules, write "none" if the business has no special rules.
- tables: names separated by commas.
- services.payments: payfast, yoco, paystack or none.
- services.sms and services.email: what is sent and when, or "none" if they do not want it. Leave a field alone while you simply do not know yet.`

const tools: Anthropic.Tool[] = [
  {
    name: 'set_brief_field',
    description: 'Save what you have learned into one field of the brief. Call it once for each field you learned something about.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        field: { type: 'string', enum: [...briefFields] },
        value: { type: 'string', description: 'The value, in the format given for the field.' },
      },
      required: ['field', 'value'],
      additionalProperties: false,
    },
  },
  {
    name: 'ask_question',
    description:
      'Ask the owner one question. It is shown as a card with the options to pick from and a box to type their own answer, and your turn ends there. Use it for every question.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'One short question in plain words.' },
        hint: { type: 'string', description: 'One short line saying why you ask or what to consider, or an empty string.' },
        options: {
          type: 'array',
          description: 'Two to four answers to pick from, or an empty list when only they can know the answer.',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'A few words.' },
              description: { type: 'string', description: 'What choosing this means for their business, in one short line.' },
            },
            required: ['label', 'description'],
            additionalProperties: false,
          },
        },
        multi: { type: 'boolean', description: 'True when they may pick several options, false when exactly one.' },
      },
      required: ['question', 'hint', 'options', 'multi'],
      additionalProperties: false,
    },
  },
]

const setInput = z.object({ field: z.enum(briefFields), value: z.string() })
const askInput = z.object({
  question: z.string().min(1),
  hint: z.string(),
  options: z.array(z.object({ label: z.string().min(1), description: z.string() })).max(6),
  multi: z.boolean(),
})

const imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
type ImageType = (typeof imageTypes)[number]

export function claudeAgent(apiKey: string, briefer = BRIEFER): BriefAgent {
  const client = new Anthropic({ apiKey })

  /** The conversation as Claude sees it: plain text turns, with attached files where they were sent. */
  async function asMessages({ brief, history, message, guided, loadAttachment }: Turn): Promise<Anthropic.MessageParam[]> {
    const turns: Anthropic.MessageParam[] = []
    for (const m of [...history, message]) {
      if (m.role === 'assistant') {
        const offered = m.options?.length
          ? `\n(Options offered${m.multi ? ', several allowed' : ''}: ${m.options.map((o) => o.label).join(' | ')})`
          : ''
        turns.push({ role: 'assistant', content: `${m.text}${offered}` })
        continue
      }
      const content: Anthropic.ContentBlockParam[] = []
      if (m.attachment) {
        const data = (await loadAttachment(m.attachment.key)).toString('base64')
        if (m.attachment.type === 'application/pdf') {
          content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } })
        } else if ((imageTypes as readonly string[]).includes(m.attachment.type)) {
          content.push({ type: 'image', source: { type: 'base64', media_type: m.attachment.type as ImageType, data } })
        }
      }
      content.push({ type: 'text', text: m.text })
      turns.push({ role: 'user', content })
    }
    // The brief changes every turn, so it goes last, after everything that stays the same.
    const state = `<brief>\n${JSON.stringify(brief, null, 2)}\n</brief>\n<still_missing_from_the_minimum>${
      missing(brief)
        .map((entry) => entry.label)
        .join(', ') || 'nothing'
    }</still_missing_from_the_minimum>${guided ? '\n<path>The owner is on the guided path.</path>' : ''}`
    const last = turns.at(-1)!
    ;(last.content as Anthropic.ContentBlockParam[]).push({ type: 'text', text: state })
    return turns
  }

  return {
    async turn(input) {
      let brief = input.brief
      const messages = await asMessages(input)
      const said: string[] = []

      for (let step = 0; step < MAX_STEPS; step++) {
        const response = await client.messages.create({
          model: briefer,
          max_tokens: 8000,
          system,
          tools,
          messages,
          output_config: { effort: 'low' },
        })
        if (response.stop_reason === 'refusal') {
          return { brief, reply: { role: 'assistant', text: 'I can only help with business apps. Tell me what your business needs!' } }
        }

        let asked: z.infer<typeof askInput> | null = null
        const results: Anthropic.ToolResultBlockParam[] = []
        for (const block of response.content) {
          if (block.type === 'text' && block.text.trim()) said.push(block.text.trim())
          if (block.type !== 'tool_use') continue
          const result = (content: string, isError = false): Anthropic.ToolResultBlockParam => ({
            type: 'tool_result',
            tool_use_id: block.id,
            content,
            is_error: isError,
          })
          if (block.name === 'set_brief_field') {
            const parsed = setInput.safeParse(block.input)
            try {
              if (!parsed.success) throw new Error('field and value are both needed')
              brief = setBriefField(brief, parsed.data.field as BriefField, parsed.data.value)
              results.push(result('Saved.'))
            } catch (err) {
              results.push(result(`Not saved. ${(err as Error).message}`, true))
            }
          } else if (block.name === 'ask_question') {
            const parsed = askInput.safeParse(block.input)
            if (parsed.success) asked ??= parsed.data
            results.push(result(parsed.success ? 'Shown to the owner.' : 'Not shown: a question is needed.', !parsed.success))
          } else {
            results.push(result('There is no such tool.', true))
          }
        }

        // A question ends the turn: the owner answers next.
        if (asked) {
          const lead = said.join('\n\n')
          const options: BriefOption[] = asked.options
            .slice(0, 4)
            .map((o) => ({ label: o.label.trim(), ...(o.description.trim() && { description: o.description.trim() }) }))
          return {
            brief,
            reply: {
              role: 'assistant',
              text: lead ? `${lead}\n\n${asked.question}` : asked.question,
              ...(asked.hint.trim() && { hint: asked.hint.trim() }),
              ...(options.length && { options, multi: asked.multi }),
            },
          }
        }
        if (response.stop_reason !== 'tool_use') break
        messages.push({ role: 'assistant', content: response.content }, { role: 'user', content: results })
      }

      if (!missing(brief).length) brief = completeBrief(brief)
      return { brief, reply: { role: 'assistant', text: said.join('\n\n') || 'Noted. What else should I know?' } }
    },

    async classify(brief, messages) {
      const verdict = z.object({
        allowed: z.boolean(),
        rule: z.string(),
        reason: z.string(),
        evidence: z.string(),
      })
      const response = await client.messages.parse({
        model: CHECKER,
        max_tokens: 1000,
        system: `You check app briefs for BMS Lab, which builds and hosts apps for South African small businesses. Decide whether the app described is for an activity that needs a licence or registration in South Africa (lending or credit, gambling or lotteries, investment or insurance services, selling medicines, alcohol or firearms, debt collection, private security) or that is not allowed at all (pyramid schemes, messaging people who did not agree to it, collecting passwords or bank details, pretending to be a bank or SARS). Ordinary businesses such as salons, trades, shops, food, tutoring and clubs are allowed. Answer allowed=false only when the brief clearly describes one of these; when unsure, allow it. For a refusal give a short rule name, one plain sentence for the owner saying what is needed, and the words from the brief that show it. Otherwise leave the three strings empty.`,
        messages: [
          {
            role: 'user',
            content: `<brief>\n${JSON.stringify(brief, null, 2)}\n</brief>\n<owner_said>\n${messages
              .filter((m) => m.role === 'user')
              .map((m) => m.text)
              .join('\n')}\n</owner_said>`,
          },
        ],
        output_config: { effort: 'low', format: zodOutputFormat(verdict) },
      })
      const parsed = response.parsed_output
      if (!parsed || parsed.allowed) return null
      return { rule: parsed.rule || 'model', severity: 'medium', reason: parsed.reason, evidence: parsed.evidence }
    },
  }
}
