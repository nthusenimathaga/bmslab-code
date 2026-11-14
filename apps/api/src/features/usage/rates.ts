import { schema, type Db } from '@bms/db'
import { randRate } from '@bms/shared/numbers'
import { desc, eq } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { Audit } from '../audit/service'

/**
 * Rand to the US dollar. The AI is paid for in dollars while build usage limits are in rand, so
 * every cost is turned into rand once, when a sandbox reports it, at the rate in use then, and
 * kept that way: a later rate never changes what was used.
 *
 * The rate in use is the day's market rate with RATE_BUFFER on top, for card fees and the
 * rand moving during the day, and never below the floor (USD_ZAR_FLOOR). The market rate comes
 * from the European Central Bank's reference rates, read once a day. When the feed is down the
 * last rate stays in use, and the watch tells the team once it has not been read for a while.
 */

/** Added to the market rate before it is counted. */
export const RATE_BUFFER = 0.05
/** A market rate outside this range is a broken answer, not the rand, and is not used. */
export const SANE_MARKET = { min: 8, max: 60 } as const
/** A move this large from the last rate is used, but written to the audit log for the team. */
export const BIG_MOVE = 0.1
/** Read the feed again once the last good read is this old. */
const READ_EVERY_MS = 20 * 60 * 60_000
/** And after a failed read, wait this long before trying again. */
const RETRY_MS = 60 * 60_000
/** Where the last good read of the feed is noted, for the watch. */
export const RATE_CHECKED = 'rate_checked'

const FEED = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=ZAR'

export type Rate = { rate: number; market: number | null; day: string | null; source: string; at: Date | null }

/** The feed's answer, or null when it is not a usable rand rate. */
export function readFeed(body: unknown): { day: string; market: number } | null {
  if (!body || typeof body !== 'object') return null
  const { base, date, rates } = body as { base?: unknown; date?: unknown; rates?: { ZAR?: unknown } }
  const market = rates?.ZAR
  if (base !== 'USD' || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  if (typeof market !== 'number' || !Number.isFinite(market) || market < SANE_MARKET.min || market > SANE_MARKET.max) return null
  return { day: date, market }
}

/** What BMS counts for a market rate. */
export const buffered = (market: number) => Math.round(market * (1 + RATE_BUFFER) * 10_000) / 10_000

/** Millionths of a rand for a cost in US dollars, at a rate. */
export const microZar = (costUsd: number, rate: number) => Math.round(costUsd * rate * 1_000_000)

export function createRates(deps: { db: Db; floor: number; audit: Audit; log: FastifyBaseLogger; fetch?: typeof fetch }) {
  const { db, floor, log } = deps
  const get = deps.fetch ?? fetch
  let tried = 0

  /** The rate in use now: the newest row, or the floor when there is none or it is lower. */
  async function current(): Promise<Rate> {
    const [row] = await db.select().from(schema.exchangeRates).orderBy(desc(schema.exchangeRates.createdAt)).limit(1)
    if (!row || row.rate < floor) return { rate: floor, market: row?.market ?? null, day: row?.day ?? null, source: row ? 'floor' : 'floor (no rate yet)', at: row?.createdAt ?? null }
    return { rate: row.rate, market: row.market, day: row.day, source: row.source, at: row.createdAt }
  }

  /** Keep a new market rate, unless it is the one in use already. */
  async function keep(day: string, market: number, source: string) {
    const [last] = await db.select().from(schema.exchangeRates).orderBy(desc(schema.exchangeRates.createdAt)).limit(1)
    // The feed's same answer again changes nothing, and a rate an operator set holds until the feed has a newer day.
    if (last && source === 'feed' && (last.source === 'operator' ? day <= last.day : last.day === day && last.market === market)) {
      return { changed: false, rate: Math.max(last.rate, floor) }
    }
    const rate = buffered(market)
    await db.insert(schema.exchangeRates).values({ day, market, rate, source })
    const counted = Math.max(rate, floor)
    if (last && Math.abs(market - last.market) / last.market > BIG_MOVE) {
      const text = `The rand moved from ${randRate(last.market)} to ${randRate(market)} to the dollar. AI costs now count at ${randRate(counted)}${counted > rate ? ', the floor' : ''}.`
      log.warn(text)
      await deps.audit.system('Exchange rate', text).catch((err: unknown) => log.error(err))
    }
    return { changed: true, rate: counted }
  }

  const checked = (now: Date) =>
    db
      .insert(schema.platformMeta)
      .values({ key: RATE_CHECKED, value: now.toISOString() })
      .onConflictDoUpdate({ target: schema.platformMeta.key, set: { value: now.toISOString(), updatedAt: now } })

  return {
    current,
    /** The rand to the dollar to count a cost at now. */
    usdZar: async () => (await current()).rate,

    /**
     * Read the feed when the last good read is old: hourly, so a day's rate is in use within the
     * hour, and a failed read is tried again an hour later. Never throws.
     */
    async refresh(now = new Date(), force = false) {
      if (!force && now.getTime() - tried < RETRY_MS) return null
      const [last] = await db.select().from(schema.platformMeta).where(eq(schema.platformMeta.key, RATE_CHECKED)).limit(1)
      if (!force && last && now.getTime() - new Date(last.value).getTime() < READ_EVERY_MS) return null
      tried = now.getTime()
      try {
        const res = await get(FEED, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json' } })
        if (!res.ok) throw new Error(`the rate feed answered ${res.status}`)
        const read = readFeed(await res.json())
        if (!read) throw new Error('the rate feed gave no usable rand rate')
        const kept = await keep(read.day, read.market, 'feed')
        await checked(now)
        return { ...read, ...kept }
      } catch (err) {
        log.error(err, 'Could not read the rand to dollar rate; the last one stays in use')
        return null
      }
    },

    /** An operator sets the market rate by hand, when the feed is down for long or wrong. */
    async set(market: number, now = new Date()) {
      if (!Number.isFinite(market) || market < SANE_MARKET.min || market > SANE_MARKET.max) {
        throw new Error(`A rand rate must be between ${SANE_MARKET.min} and ${SANE_MARKET.max}`)
      }
      const day = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' })
      return keep(day, market, 'operator')
    },
  }
}

export type ExchangeRates = ReturnType<typeof createRates>
