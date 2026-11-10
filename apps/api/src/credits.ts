import { schema, type Db } from '@bms/db'
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm'

/**
 * Credits. Every change is a row in the ledger and the balance is their sum.
 * The monthly allowance belongs to its month: it is added the first time the balance is read
 * in a new month and stops counting when the month ends, so it never rolls over. Rows without
 * a month (top-ups, adjustments) never expire.
 */

/** The allowance month a moment falls in, as YYYY-MM in South African time. */
export function period(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit' }).formatToParts(now)
  const part = (type: string) => parts.find((p) => p.type === type)!.value
  return `${part('year')}-${part('month')}`
}

/** The date the next allowance arrives, as YYYY-MM-DD. */
export function nextReset(now = new Date()): string {
  const [year, month] = period(now).split('-').map(Number) as [number, number]
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`
}

type Reader = Pick<Db, 'select' | 'insert'>

/** Add this month's allowance if the workspace does not have it yet. Safe to call at any time. */
async function ensureAllowance(db: Reader, workspaceId: string, month: string) {
  const [plan] = await db
    .select({ monthlyCredits: schema.plansCatalog.monthlyCredits })
    .from(schema.workspaces)
    .innerJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1)
  if (!plan) return
  await db
    .insert(schema.creditLedger)
    .values({ workspaceId, kind: 'allowance', amount: plan.monthlyCredits, period: month, reason: 'Monthly allowance' })
    .onConflictDoNothing()
}

const counts = (workspaceId: string, month: string) =>
  and(
    eq(schema.creditLedger.workspaceId, workspaceId),
    or(isNull(schema.creditLedger.period), eq(schema.creditLedger.period, month)),
  )

/** Credits the workspace can spend now. */
export async function balance(db: Reader, workspaceId: string, now = new Date()): Promise<number> {
  const month = period(now)
  await ensureAllowance(db, workspaceId, month)
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${schema.creditLedger.amount}), 0)` })
    .from(schema.creditLedger)
    .where(counts(workspaceId, month))
  return Number(row?.total ?? 0)
}

/** The rows behind the balance, newest first. */
export async function ledger(db: Reader, workspaceId: string, now = new Date()) {
  const month = period(now)
  const total = await balance(db, workspaceId, now)
  const entries = await db
    .select({
      kind: schema.creditLedger.kind,
      amount: schema.creditLedger.amount,
      period: schema.creditLedger.period,
      reason: schema.creditLedger.reason,
      at: schema.creditLedger.createdAt,
    })
    .from(schema.creditLedger)
    .where(counts(workspaceId, month))
    .orderBy(desc(schema.creditLedger.createdAt))
    .limit(100)
  return { balance: total, period: month, resetsOn: nextReset(now), entries }
}
