import { schema, type Db } from '@bms/db'
import { cardDriver, payfastCardUpdateUrl, payfastConfirm, payfastForm, payfastNotification, payfastPage, type PayfastKeys } from '@bms/providers'
import { open, seal } from '@bms/shared'
import type { Billing, Invoice, Paid } from '@bms/shared/account'
import { GRACE_DAYS, LOW_CREDITS_SHARE, topUpPacks } from '@bms/shared/limits'
import { and, desc, eq, gt, inArray, isNotNull, lt, ne, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { BillingConfig } from '../../core/config'
import { refuse, type Member } from '../../core/http'
import type { Notifier } from '../../core/notify'
import { balance, nextReset, period } from '../credits/service'

/**
 * What a workspace pays BMS Lab: the monthly plan, credit top-ups and domains.
 *
 * Everything paid for starts as an invoice. A workspace with a saved card is charged at once,
 * through PayFast's token for that card; one without is sent to PayFast's own page, and that
 * first payment saves the card. An invoice is marked paid only when PayFast says the money
 * moved, and what was bought (credits, a domain) follows from that and from nothing else.
 *
 * The plan is charged on the 1st of each month. If the charge fails, building carries on for
 * a week while the owner is reminded, then pauses until it is paid. Published apps keep running.
 */

type InvoiceRow = typeof schema.invoices.$inferSelect
const DAY = 24 * 60 * 60 * 1000

/** "November 2026" for 2026-11. */
const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Whether building is paused for a workspace: its plan has been unpaid for longer than the grace period. */
export async function buildingPaused(db: Pick<Db, 'select'>, workspaceId: string, now = new Date()): Promise<boolean> {
  const [row] = await db.select({ failedAt: schema.billing.failedAt }).from(schema.billing).where(eq(schema.billing.workspaceId, workspaceId)).limit(1)
  return Boolean(row?.failedAt && now.getTime() > row.failedAt.getTime() + GRACE_DAYS * DAY)
}

/** Refuse to start building while the plan is unpaid past its grace period. */
export async function requireBuilding(db: Pick<Db, 'select'>, workspaceId: string) {
  if (await buildingPaused(db, workspaceId)) {
    throw refuse(402, 'billing_paused', 'Building is paused because this month’s plan has not been paid. Pay it on the Billing page to carry on. Your published apps keep running.')
  }
}

export function createBilling(deps: { db: Db; config: BillingConfig & { STUDIO_URL: string; SECRETS_KEY: string }; notify: Notifier; log: FastifyBaseLogger }) {
  const { db, config, notify, log } = deps
  const keys: PayfastKeys = { merchantId: config.PAYFAST_MERCHANT_ID, merchantKey: config.PAYFAST_MERCHANT_KEY, passphrase: config.PAYFAST_PASSPHRASE }
  const card = cardDriver(config.BILLING_DRIVER, { keys, sandbox: config.PAYFAST_SANDBOX })
  const whenPaid: Partial<Record<InvoiceRow['kind'], (invoice: InvoiceRow) => Promise<void>>> = {}

  const billingRow = async (workspaceId: string) => (await db.select().from(schema.billing).where(eq(schema.billing.workspaceId, workspaceId)).limit(1))[0] ?? null
  const setBilling = (workspaceId: string, set: Partial<typeof schema.billing.$inferInsert>) =>
    db
      .insert(schema.billing)
      .values({ workspaceId, ...set })
      .onConflictDoUpdate({ target: schema.billing.workspaceId, set: { ...set, updatedAt: new Date() } })

  /** PayFast says an invoice was paid. Safe to hear twice: what was bought is handed over once. */
  async function settle(invoiceId: string, providerRef: string, token: string | null) {
    const [invoice] = await db
      .update(schema.invoices)
      .set({ status: 'paid', paidAt: new Date(), providerRef })
      .where(and(eq(schema.invoices.id, invoiceId), ne(schema.invoices.status, 'paid')))
      .returning()
    if (!invoice) return
    if (token) await setBilling(invoice.workspaceId, { cardToken: seal(token, config.SECRETS_KEY) })
    if (invoice.kind === 'topup' && invoice.credits) {
      await db.insert(schema.creditLedger).values({ workspaceId: invoice.workspaceId, kind: 'topup', amount: invoice.credits, reason: invoice.description, createdBy: invoice.createdBy })
    }
    if (invoice.kind === 'plan') await setBilling(invoice.workspaceId, { failedAt: null, remindedAt: null })
    await whenPaid[invoice.kind]?.(invoice)
  }

  /** Charge the saved card for an invoice. False when there is no card or the charge did not go through. */
  async function chargeCard(invoice: InvoiceRow): Promise<{ ok: true } | { ok: false; reason: string | null }> {
    const row = await billingRow(invoice.workspaceId)
    if (!row?.cardToken) return { ok: false, reason: null }
    const result = await card
      .charge(open(row.cardToken, config.SECRETS_KEY), { amountCents: invoice.amountCents, itemName: invoice.description, reference: invoice.id })
      .catch((err: Error) => ({ ok: false as const, reason: err.message }))
    if (!result.ok) {
      log.warn(`invoice ${invoice.number}: the card was not charged: ${result.reason}`)
      await db.update(schema.invoices).set({ status: 'failed' }).where(and(eq(schema.invoices.id, invoice.id), ne(schema.invoices.status, 'paid')))
      return { ok: false, reason: result.reason }
    }
    await settle(invoice.id, result.paymentId, null)
    return { ok: true }
  }

  /** Pay an invoice now: with the saved card, or by sending the owner to PayFast's page. */
  async function pay(invoice: InvoiceRow): Promise<Paid> {
    const charged = await chargeCard(invoice)
    if (charged.ok) return { paid: true }
    if (charged.reason !== null) throw refuse(402, 'card_declined', 'Your card was not charged. Check the card with your bank, or change it, and try again.')
    return { paid: false, redirect: `${config.STUDIO_URL}/api/billing/pay/${invoice.id}` }
  }

  const invoiceView = (row: InvoiceRow): Invoice => ({ id: row.id, number: row.number, at: (row.paidAt ?? row.createdAt).toISOString(), description: row.description, amountCents: row.amountCents, status: row.status })

  return {
    /** Run this when an invoice of a kind is paid, to hand over what was bought. */
    onPaid(kind: InvoiceRow['kind'], handler: (invoice: InvoiceRow) => Promise<void>) {
      whenPaid[kind] = handler
    },

    /** Make an invoice and pay it. Used for anything bought on the spot, such as a domain. */
    async charge(viewer: Member, item: { kind: 'topup' | 'domain'; description: string; amountCents: number; credits?: number; domain?: string; appId?: string }): Promise<Paid> {
      const [invoice] = await db.insert(schema.invoices).values({ workspaceId: viewer.workspace.id, createdBy: viewer.user.id, ...item }).returning()
      return pay(invoice!)
    },

    /** Charge the saved card for something the platform itself bills, such as a renewal. True when it was paid. */
    async chargeSaved(workspaceId: string, item: { kind: 'domain'; description: string; amountCents: number; domain?: string; appId?: string }): Promise<boolean> {
      const [invoice] = await db.insert(schema.invoices).values({ workspaceId, ...item }).returning()
      const charged = await chargeCard(invoice!)
      // With no card on file the invoice still stands, for the owner to pay on the Billing page.
      if (!charged.ok && charged.reason === null) await db.update(schema.invoices).set({ status: 'failed' }).where(eq(schema.invoices.id, invoice!.id))
      return charged.ok
    },

    async view(viewer: Member, now = new Date()): Promise<Billing> {
      const workspaceId = viewer.workspace.id
      const month = period(now)
      const [plan] = await db.select().from(schema.plansCatalog).where(eq(schema.plansCatalog.key, viewer.workspace.plan)).limit(1)
      // "This month" is the allowance month, which follows South African time.
      const thisMonth = sql`to_char(${schema.creditLedger.createdAt} at time zone 'Africa/Johannesburg', 'YYYY-MM') = ${month}`
      const usage = await db
        .select({ appId: schema.creditLedger.appId, app: schema.apps.name, credits: sql<number>`-sum(${schema.creditLedger.amount})::int` })
        .from(schema.creditLedger)
        .leftJoin(schema.apps, eq(schema.apps.id, schema.creditLedger.appId))
        .where(and(eq(schema.creditLedger.workspaceId, workspaceId), eq(schema.creditLedger.kind, 'charge'), thisMonth))
        .groupBy(schema.creditLedger.appId, schema.apps.name)
        .orderBy(sql`3 desc`)
      const row = await billingRow(workspaceId)
      const invoices = await db.select().from(schema.invoices).where(eq(schema.invoices.workspaceId, workspaceId)).orderBy(desc(schema.invoices.createdAt)).limit(36)
      const owed = invoices.find((i) => i.kind === 'plan' && i.status !== 'paid')
      const pausesAt = row?.failedAt ? new Date(row.failedAt.getTime() + GRACE_DAYS * DAY) : null
      return {
        workspace: viewer.workspace.name,
        balance: await balance(db, workspaceId, now),
        used: usage.reduce((sum, u) => sum + u.credits, 0),
        allowance: plan?.monthlyCredits ?? 0,
        resetsOn: nextReset(now),
        plan: { name: plan?.name ?? '', priceCents: plan?.priceCents ?? 0 },
        packs: [...topUpPacks],
        card: {
          saved: Boolean(row?.cardToken),
          // PayFast has no card-change page in its sandbox.
          changeUrl: row?.cardToken && !config.PAYFAST_SANDBOX ? payfastCardUpdateUrl(open(row.cardToken, config.SECRETS_KEY), `${config.STUDIO_URL}/billing`) : null,
        },
        due: owed && pausesAt ? { invoiceId: owed.id, amountCents: owed.amountCents, pausesOn: pausesAt.toISOString(), paused: now > pausesAt } : null,
        usage: usage.map((u) => ({ app: u.app ?? 'A deleted app', credits: u.credits })),
        // An invoice the owner walked away from on PayFast's page is not worth showing.
        invoices: invoices.filter((i) => i.status !== 'pending' || i.kind === 'plan').map(invoiceView),
        canManage: viewer.role === 'owner',
      }
    },

    /** Buy one of the credit packs. */
    async topUp(viewer: Member, credits: number): Promise<Paid> {
      const pack = topUpPacks.find((p) => p.credits === credits)
      if (!pack) throw refuse(400, 'invalid', 'Choose one of the credit packs.')
      return this.charge(viewer, { kind: 'topup', description: `${pack.credits.toLocaleString('en-US')} credit top-up`, amountCents: pack.priceCents, credits: pack.credits })
    },

    /** Pay an invoice that is still owed: this month's plan after a failed charge. */
    async payInvoice(viewer: Member, invoiceId: string): Promise<Paid> {
      const [invoice] = await db.select().from(schema.invoices).where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.workspaceId, viewer.workspace.id))).limit(1)
      if (!invoice || invoice.status === 'paid') throw refuse(404, 'not_found', 'That invoice is not waiting to be paid.')
      return pay(invoice)
    },

    /** The page that sends the owner on to PayFast to pay an invoice, saving the card for next time. */
    async payPage(viewer: Member, invoiceId: string): Promise<string> {
      const [invoice] = await db.select().from(schema.invoices).where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.workspaceId, viewer.workspace.id))).limit(1)
      if (!invoice || invoice.status === 'paid') throw refuse(404, 'not_found', 'That invoice is not waiting to be paid.')
      return payfastPage(
        payfastForm(
          keys,
          {
            returnUrl: `${config.STUDIO_URL}/billing?paid=${invoice.number}`,
            cancelUrl: `${config.STUDIO_URL}/billing`,
            notifyUrl: `${config.STUDIO_URL}/api/hooks/payfast`,
            reference: invoice.id,
            amountCents: invoice.amountCents,
            itemName: `BMS Lab: ${invoice.description}`,
            tokenize: true,
          },
          config.PAYFAST_SANDBOX,
        ),
      )
    },

    /** PayFast's notification about one of BMS Lab's own invoices. Gives why it was refused, or null. */
    async notification(rawBody: string, ip: string): Promise<string | null> {
      const told = payfastNotification(rawBody, keys)
      if (!told) return 'its signature is not PayFast’s'
      const [invoice] = /^[0-9a-f-]{36}$/.test(told.reference) ? await db.select().from(schema.invoices).where(eq(schema.invoices.id, told.reference)).limit(1) : []
      if (!invoice) return `there is no invoice ${told.reference}`
      if (!told.complete) return null
      if (Math.abs(told.amountCents - invoice.amountCents) > 1) return `PayFast reported ${told.amountCents} cents, the invoice is for ${invoice.amountCents}`
      if (config.PAYFAST_ONLINE) {
        const problem = await payfastConfirm(rawBody, ip, config.PAYFAST_SANDBOX)
        if (problem) return problem
      }
      await settle(invoice.id, told.paymentId, told.token)
      return null
    },

    /** After credits were used: tell the owners once a month when little of the allowance is left. */
    async creditsUsed(workspaceId: string, now = new Date()) {
      const month = period(now)
      const [plan] = await db
        .select({ monthlyCredits: schema.plansCatalog.monthlyCredits })
        .from(schema.workspaces)
        .innerJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
        .where(eq(schema.workspaces.id, workspaceId))
        .limit(1)
      const left = await balance(db, workspaceId, now)
      if (!plan || left >= plan.monthlyCredits * LOW_CREDITS_SHARE) return
      if ((await billingRow(workspaceId))?.lowCreditsTold === month) return
      await setBilling(workspaceId, { lowCreditsTold: month })
      await notify.tell(workspaceId, 'credits', {
        subject: `You have ${left} credits left`,
        text: `Your workspace has ${left} credits left this month. Your allowance of ${plan.monthlyCredits} arrives again on ${nextReset(now)}; you can top up before then, and top-up credits never expire.`,
        path: '/billing',
      })
    },

    /**
     * The monthly charge and its reminders. Safe to run as often as wanted: a month's plan is
     * invoiced once. A workspace is first charged in the month after it was made. An operator
     * can run it for one workspace alone.
     */
    async tick(now = new Date(), onlyWorkspaceId?: string) {
      const month = period(now)
      const only = onlyWorkspaceId ? eq(schema.workspaces.id, onlyWorkspaceId) : undefined
      const due = await db
        .select({ workspace: schema.workspaces, plan: schema.plansCatalog })
        .from(schema.workspaces)
        .innerJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
        .where(and(only, gt(schema.plansCatalog.priceCents, 0), sql`to_char(${schema.workspaces.createdAt} at time zone 'Africa/Johannesburg', 'YYYY-MM') < ${month}`))
      for (const { workspace, plan } of due) {
        const [invoice] = await db
          .insert(schema.invoices)
          .values({ workspaceId: workspace.id, kind: 'plan', period: month, description: `${plan.name} plan · ${monthName(month)}`, amountCents: plan.priceCents })
          .onConflictDoNothing()
          .returning()
        if (!invoice) continue
        if ((await chargeCard(invoice)).ok) continue
        await setBilling(workspace.id, { failedAt: now, remindedAt: now })
        await notify.tell(workspace.id, 'attention', {
          subject: 'This month’s plan could not be charged',
          text: `We could not charge your card for ${invoice.description}. Pay it on the Billing page within ${GRACE_DAYS} days to keep building. Your published apps keep running either way.`,
          path: '/billing',
        })
      }

      // Every second day of the grace period, and once when building pauses.
      const unpaid = await db
        .select()
        .from(schema.billing)
        .where(and(onlyWorkspaceId ? eq(schema.billing.workspaceId, onlyWorkspaceId) : undefined, isNotNull(schema.billing.failedAt), lt(schema.billing.remindedAt, new Date(now.getTime() - 2 * DAY))))
      for (const row of unpaid) {
        const pausesAt = row.failedAt!.getTime() + GRACE_DAYS * DAY
        // After the pause, one last notice and then no more.
        if (row.remindedAt!.getTime() > pausesAt) continue
        await setBilling(row.workspaceId, { remindedAt: now })
        const paused = now.getTime() > pausesAt
        await notify.tell(row.workspaceId, 'attention', {
          subject: paused ? 'Building is paused until your plan is paid' : 'Your plan is still unpaid',
          text: paused
            ? 'This month’s plan has not been paid, so building is paused. Pay it on the Billing page to carry on. Your published apps keep running.'
            : `This month’s plan has not been paid. Building pauses on ${new Date(pausesAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'Africa/Johannesburg' })} unless it is paid before then.`,
          path: '/billing',
        })
      }
    },

    /** Invoices that are owed, for whoever needs to see them. */
    owed: (workspaceId: string) => db.select().from(schema.invoices).where(and(eq(schema.invoices.workspaceId, workspaceId), inArray(schema.invoices.status, ['pending', 'failed']), eq(schema.invoices.kind, 'plan'))),
  }
}

export type BillingService = ReturnType<typeof createBilling>
