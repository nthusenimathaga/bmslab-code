import Anthropic from '@anthropic-ai/sdk'
import type { schema } from '@bms/db'
import type { FastifyBaseLogger } from 'fastify'

/**
 * The request router. Before a change the owner asked for in chat goes to the builder, its
 * size is judged: a small one (wording, a colour, a label) goes to the quick, cheap model
 * with a small budget, and anything else to the model that builds features. Rules decide
 * where they can; the quick model is asked only when the rules cannot tell.
 */

export type Size = 'small' | 'standard'

const cosmetic = /\b(colou?rs?|fonts?|text|wording|word|typo|spelling|labels?|heading|titles?|rename|logo|spacing|bigger|smaller|bold|accent|theme|caption|placeholder|capital|lowercase|uppercase)\b/i
// Words that mean something is being added or its behaviour changed, wherever it is.
const structural =
  /\b(add|new|create|build|integrat\w*|pay\w*|deposits?|sms|emails?|remind\w*|sign.?in|log.?in|roles?|permissions?|uploads?|calendar|schedule|api|connect\w*|notif\w*|export|import|reports?|tables?|columns?|fields?|delete|remove)\b/i

/** What the rules alone make of a request. Null when they cannot tell. */
export function sizeByRules(prompt: string, context: schema.RunContext = {}): Size | null {
  const text = prompt.trim()
  // A photo or a document to work from means real work.
  if (context.attachment || text.length > 400) return 'standard'
  if (structural.test(text)) return 'standard'
  if (text.length <= 160 && cosmetic.test(text)) return 'small'
  return null
}

/** Credits a small change may use before the owner is asked. */
export const SMALL_BUDGET = 20

export function createRouter(config: { AI_DRIVER: 'fake' | 'anthropic'; ANTHROPIC_API_KEY?: string; PLAN_MODEL: string; BUILD_MODEL: string }, log: FastifyBaseLogger) {
  const client = config.AI_DRIVER === 'anthropic' && config.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: config.ANTHROPIC_API_KEY }) : null

  /** Ask the quick model. Anything but a clear "small" is treated as standard. */
  async function ask(prompt: string): Promise<Size> {
    if (!client) return 'standard'
    try {
      const response = await client.messages.create({
        model: config.PLAN_MODEL,
        max_tokens: 20,
        system:
          'You size change requests for an app builder. Answer with one word. SMALL: a change to wording, colours, spacing or one existing element, touching a file or two. STANDARD: anything that adds or changes behaviour, data, pages or integrations, or that you are unsure about.',
        messages: [{ role: 'user', content: prompt.slice(0, 2000) }],
      })
      const word = response.content.find((block) => block.type === 'text')?.text.trim().toUpperCase() ?? ''
      return word.startsWith('SMALL') ? 'small' : 'standard'
    } catch (err) {
      log.warn(`the router could not ask the model: ${(err as Error).message}`)
      return 'standard'
    }
  }

  return {
    /** The model and the budget for a change the owner asked for. */
    async route(prompt: string, context: schema.RunContext, standardBudget: number): Promise<{ size: Size; model: string; budget: number }> {
      const size = sizeByRules(prompt, context) ?? (await ask(prompt))
      return size === 'small' ? { size, model: config.PLAN_MODEL, budget: Math.min(SMALL_BUDGET, standardBudget) } : { size, model: config.BUILD_MODEL, budget: standardBudget }
    },
  }
}

export type RequestRouter = ReturnType<typeof createRouter>
