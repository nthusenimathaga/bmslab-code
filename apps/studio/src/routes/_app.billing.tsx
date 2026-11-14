import type { AppUsage, Billing as BillingData, Cycle, Invoice, MessageUsage, Paid } from '@bms/shared/account'
import { storageLimits } from '@bms/shared/limits'
import { listPrice, topUpPrice, topUps, WARN_PERCENT, type Channel } from '@bms/shared/usage'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type CSSProperties } from 'react'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
import { UsageBars } from '../components/UsageRing'
import { Tabs } from '../features/dashboard/components/parts'
import { Popup } from '../features/workspace/components/Popup'
import { api } from '../lib/api'
import { bytes, count, rand, resets } from '../lib/format'
import { useAction } from '../lib/hooks'
import { invoicePdf, save } from '../lib/invoice'

const tabs = ['usage', 'messages', 'invoices'] as const
type Tab = (typeof tabs)[number]
type Search = { paid?: string; tab?: Tab }

export const Route = createFileRoute('/_app/billing')({
  validateSearch: (search): Search => ({
    ...(typeof search.paid === 'string' || typeof search.paid === 'number' ? { paid: String(search.paid) } : {}),
    ...(tabs.includes(search.tab as Tab) ? { tab: search.tab as Tab } : {}),
  }),
  loader: () => api<BillingData>('/billing'),
  component: Billing,
})

const day = (date: string) => new Date(date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long' })
const short = (date: string) => new Date(date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
const names: Record<Channel, { one: string; many: string }> = { sms: { one: 'SMS', many: 'SMS' }, email: { one: 'email', many: 'emails' } }

function Billing() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const { paid, tab = 'usage' } = Route.useSearch()
  const billing = Route.useLoaderData()
  const [topping, setTopping] = useState<Channel | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()

  /** Pay for something: it is paid on the saved card, or the owner goes to PayFast's page. */
  const pay = (path: string, body: object | undefined, done: string) =>
    action.run(async () => {
      setNotice(null)
      const result = await api<Paid>(path, { method: 'POST', body })
      if (!result.paid) return window.location.assign(result.redirect)
      await router.invalidate()
      setTopping(null)
      setNotice(done)
    })

  const switchCycle = (cycle: Cycle) =>
    action.run(async () => {
      await api('/billing/cycle', { method: 'POST', body: { cycle } })
      await router.invalidate()
    })

  // Back from PayFast: the payment counts once PayFast has told us, which can take a moment.
  const waiting = paid && !billing.invoices.some((i) => String(i.number) === paid && i.status === 'paid')
  const extra = Math.max(0, billing.apps.online - billing.apps.included)

  return (
    <div className="page">
      <TopBar me={me} current="billing" />
      <div className="scroll">
        <main className="main w-1040">
          <h1>Billing</h1>

          {waiting && (
            <p className="note note-ok" role="status" style={{ marginTop: 16 }}>
              Thank you. Your payment shows here as soon as PayFast confirms it, usually within a minute.{' '}
              <button className="linkish" onClick={() => router.invalidate()}>
                Check payment
              </button>
            </p>
          )}
          {billing.due && (
            <div
              className={`note ${billing.due.paused ? 'note-bad' : 'note-ok'}`}
              role="alert"
              style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12 }}
            >
              <span>
                {billing.due.paused
                  ? 'Building is paused until this payment is made. Your published apps keep running.'
                  : `Your payment of ${rand(billing.due.amountCents)} failed. Pay before ${day(billing.due.pausesOn)} or building pauses. Your published apps keep running.`}
              </span>
              {billing.canManage && (
                <button
                  className="b bp"
                  style={{ marginLeft: 'auto' }}
                  disabled={action.busy}
                  onClick={() => pay(`/billing/invoices/${billing.due!.invoiceId}/pay`, undefined, 'Paid. Thank you!')}
                >
                  Pay now
                </button>
              )}
            </div>
          )}
          {!topping && <Problem>{action.error}</Problem>}
          {notice && (
            <p className="note note-good" role="status" style={{ marginTop: 16 }}>
              {notice}
            </p>
          )}

          <PlanCard billing={billing} busy={action.busy} onPay={(cycle) => pay('/billing/plan', { cycle }, 'Paid. Thank you!')} onSwitch={switchCycle} />

          <div className="figures">
            <div>
              <p className="sub">Published apps</p>
              <p className="fig">
                {billing.apps.online} <span className="of">of {billing.apps.included} included</span>
              </p>
              <p className="sub">
                {extra ? `${extra} extra at ${rand(billing.apps.extraCents)} a month each` : `Then ${rand(billing.apps.extraCents)} a month each`}
              </p>
            </div>
            <div>
              <p className="sub">Test apps</p>
              <p className="fig">
                {billing.apps.test} <span className="of">of {billing.apps.testLimit}</span>
              </p>
              <p className="sub">Apps not online yet</p>
            </div>
          </div>

          <Tabs
            label="Usage, messages & invoices"
            options={[
              { id: 'usage', label: 'Usage' },
              { id: 'messages', label: 'Messages' },
              { id: 'invoices', label: 'Invoices' },
            ]}
            value={tab}
            onPick={(next) => router.navigate({ to: '/billing', search: { tab: next }, replace: true })}
          />

          <div style={{ marginTop: 18 }}>
            {tab === 'usage' && (
              <>
                <h2 className="h2">Overview</h2>
                <p className="sub" style={{ marginTop: 2 }}>
                  When a limit is used up, new builds wait until it resets.
                </p>
                <div className="panel" data-testid="usage-meters">
                  <UsageBars usage={billing.building} />
                </div>
                <h2 className="h2" style={{ marginTop: 24 }}>
                  By app · this month
                </h2>
                {billing.usage.length ? (
                  <div className="app-cards" data-testid="usage-apps">
                    {billing.usage.map((u) => (
                      <AppCard key={u.id} app={u} />
                    ))}
                  </div>
                ) : (
                  <p className="sub" style={{ marginTop: 8 }}>
                    No apps yet.
                  </p>
                )}
              </>
            )}

            {tab === 'messages' && (
              <div className="halves" style={{ marginTop: 0 }}>
                {(['sms', 'email'] as const).map((channel) => (
                  <section key={channel}>
                    <MessageBar channel={channel} usage={billing.messages[channel]} />
                    {billing.canManage && (
                      <button className="b" style={{ marginTop: 12 }} onClick={() => setTopping(channel)}>
                        <Icon name="plus" size={15} stroke={2} />
                        Top up {names[channel].many}
                      </button>
                    )}
                  </section>
                ))}
              </div>
            )}

            {tab === 'invoices' &&
              (billing.invoices.length ? (
                <div className="tw">
                  <table className="t" data-testid="invoices">
                    <tbody>
                      {billing.invoices.map((i) => (
                        <InvoiceRow key={i.id} invoice={i} workspace={billing.workspace} />
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="sub">Nothing has been charged yet.</p>
              ))}
          </div>
        </main>
      </div>

      {topping && (
        <TopUp
          channel={topping}
          billing={billing}
          busy={action.busy}
          error={action.error}
          onClose={() => setTopping(null)}
          onPay={(amount) => pay('/billing/topup', { channel: topping, amount }, `${count(amount)} ${names[topping].many} added.`)}
        />
      )}
    </div>
  )
}

/** The plan: on its trial, paid, or waiting to be paid, and the way to pay or switch. */
function PlanCard({
  billing,
  busy,
  onPay,
  onSwitch,
}: {
  billing: BillingData
  busy: boolean
  onPay: (cycle: Cycle) => void
  onSwitch: (cycle: Cycle) => void
}) {
  const plan = billing.plan
  const [cycle, setCycle] = useState<Cycle>('monthly')
  const yearTotal = plan.yearlyCents * 12
  const saving = Math.round((1 - plan.yearlyCents / plan.monthlyCents) * 100)
  const unpaid = plan.state === 'trial' || plan.state === 'ended'
  const daysLeft = plan.trialEndsAt ? Math.max(0, Math.ceil((new Date(plan.trialEndsAt).getTime() - Date.now()) / 86_400_000)) : 0

  return (
    <section className="billing-plan" data-testid="plan">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <p className="sub">Your plan</p>
          <h2 className="h2" style={{ marginTop: 2 }}>
            {plan.name}
            {plan.state === 'trial' && <span className="tag">Free trial</span>}
            {plan.state === 'ended' && <span className="tag bad">Trial ended</span>}
            {plan.state === 'unpaid' && <span className="tag bad">Payment failed</span>}
          </h2>
        </div>
        {!unpaid && (
          <p className="price">
            {rand(plan.cycle === 'yearly' ? plan.yearlyCents : plan.monthlyCents)}{' '}
            <span className="sub">a month{plan.cycle === 'yearly' && ', billed yearly'}</span>
          </p>
        )}
      </div>

      {plan.state === 'trial' && (
        <p className="lead">
          {daysLeft ? `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left` : 'Ends today'}, until {day(plan.trialEndsAt!)}. Pay any time to keep building after
          it.
        </p>
      )}
      {plan.state === 'ended' && <p className="lead">Your free trial has ended. Building is paused and your published apps are taking a break until you pay.</p>}
      {plan.renewsAt && !unpaid && (
        <p className="lead">
          Renews {day(plan.renewsAt)}
          {plan.nextCycle && `, then ${plan.nextCycle}`}.
        </p>
      )}

      {unpaid && billing.canManage && (
        <div className="cycles">
          <div className="seg" role="tablist" aria-label="How often to pay">
            <button role="tab" aria-selected={cycle === 'monthly'} onClick={() => setCycle('monthly')}>
              Monthly
            </button>
            <button role="tab" aria-selected={cycle === 'yearly'} onClick={() => setCycle('yearly')}>
              Yearly · save {saving}%
            </button>
          </div>
          <p className="price">
            {cycle === 'monthly' ? rand(plan.monthlyCents) : rand(plan.yearlyCents)}{' '}
            <span className="sub">a month{cycle === 'yearly' && `, ${rand(yearTotal)} paid once a year`}</span>
          </p>
          <button className="b bp" disabled={busy} onClick={() => onPay(cycle)}>
            {busy ? 'Paying…' : `Pay ${rand(cycle === 'monthly' ? plan.monthlyCents : yearTotal)}`}
          </button>
        </div>
      )}
      {unpaid && !billing.canManage && <p className="sub">Only an Owner can pay for the plan.</p>}

      {!unpaid && billing.canManage && (
        <p className="sub" style={{ marginTop: 10 }}>
          {plan.nextCycle ? (
            <>
              Switches to {plan.nextCycle} at the next renewal.{' '}
              <button className="linkish" disabled={busy} onClick={() => onSwitch(plan.cycle)}>
                Stay {plan.cycle}
              </button>
            </>
          ) : plan.cycle === 'monthly' ? (
            <button className="linkish" disabled={busy} onClick={() => onSwitch('yearly')}>
              Switch to yearly at the next renewal and save {saving}%
            </button>
          ) : (
            <button className="linkish" disabled={busy} onClick={() => onSwitch('monthly')}>
              Switch to monthly at the next renewal
            </button>
          )}
          {billing.card.saved && billing.card.changeUrl && (
            <>
              {' · '}
              <a href={billing.card.changeUrl}>Change card</a>
            </>
          )}
        </p>
      )}
    </section>
  )
}

/** One app: its share of this month's building, and what it stores against its limits. */
function AppCard({ app }: { app: AppUsage }) {
  const stored = app.online ? app.live : app.test
  const limit = storageLimits[app.online ? 'live' : 'test']
  return (
    <div className="app-card">
      <div className="head">
        <span className="letter">{app.name.slice(0, 1).toUpperCase()}</span>
        <b title={app.name}>{app.name}</b>
        <span className={`tag ${app.online ? 'live' : 'test'}`}>{app.online ? 'Online' : 'Test'}</span>
      </div>
      <div className="row between">
        <span className="sub">Build usage</span>
        <b>{app.building}%</b>
      </div>
      <span className="bar-track">
        <span style={{ width: `${app.building}%` }} />
      </span>
      {stored ? (
        <dl>
          <div>
            <dt>Files</dt>
            <dd>
              {bytes(stored.files)} / {bytes(limit.files)}
            </dd>
          </div>
          <div>
            <dt>Database</dt>
            <dd>
              {bytes(stored.database)} / {bytes(limit.database)}
            </dd>
          </div>
        </dl>
      ) : (
        <small>Storage not measured yet</small>
      )}
    </div>
  )
}

/** This month's texts or emails against the allowance, with the top-ups left after it. */
function MessageBar({ channel, usage }: { channel: Channel; usage: MessageUsage }) {
  const fromAllowance = Math.min(usage.used, usage.allowance)
  const percent = Math.round((fromAllowance / Math.max(1, usage.allowance)) * 100)
  const tone = percent >= 100 ? ' full' : percent >= WARN_PERCENT ? ' warn' : ''
  return (
    <div data-testid={`messages-${channel}`}>
      <h2 className="h2">{channel === 'sms' ? 'SMS' : 'Emails'}</h2>
      <div className="panel">
        <div className="row between">
          <b>
            {count(fromAllowance)} of {count(usage.allowance)} this month
          </b>
          <span className="sub">{resets(usage.resetsAt)}</span>
        </div>
        <span className={`bar-track${tone}`} style={{ marginTop: 10 }}>
          <span style={{ width: `${percent}%` }} />
        </span>
        <p className="sub" style={{ marginTop: 10 }}>
          {usage.topUps
            ? `${count(usage.topUps)} top-up ${names[channel].many} left, used once the month’s are gone.`
            : 'No top-ups. Nothing rolls over to next month.'}
        </p>
      </div>
    </div>
  )
}

/** Buy texts or emails with a slider. The price per message falls as the amount grows. */
function TopUp(props: { channel: Channel; billing: BillingData; busy: boolean; error: string | null; onClose: () => void; onPay: (amount: number) => void }) {
  const range = topUps[props.channel]
  const [amount, setAmount] = useState(props.channel === 'sms' ? 500 : 20_000)
  const price = topUpPrice(props.channel, amount)
  const saved = listPrice(props.channel, amount) - price
  const name = names[props.channel]
  return (
    <Popup title={`Top up ${name.many}`} onClose={props.onClose}>
      <div className="slider" data-testid="topup">
        <div className="row between">
          <p className="amt">
            {count(amount)} <span className="sub">{name.many}</span>
          </p>
          <p className="cost">
            {saved > 0 && <span className="save">Save {rand(saved)}</span>}
            {rand(price)}
          </p>
        </div>
        <input
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={amount}
          aria-label={`How many ${name.many}`}
          onChange={(e) => setAmount(Number(e.target.value))}
          style={{ '--fill': `${((amount - range.min) / (range.max - range.min)) * 100}%` } as CSSProperties}
        />
        <p className="sub" style={{ marginTop: 4, lineHeight: 1.5 }}>
          Top-ups are used once your monthly {name.many} run out and last 12 months from the day you buy them. They’re shared by all your apps.
        </p>
      </div>
      <Problem>{props.error}</Problem>
      <div className="pay-foot">
        <p className="secure">
          <Icon name="lock" size={15} />
          <span>
            Secure payments are powered by{' '}
            <a href="https://payfast.io" target="_blank" rel="noreferrer">
              PayFast
            </a>
          </span>
        </p>
        <div className="row">
          <button type="button" className="b" onClick={props.onClose}>
            Cancel
          </button>
          <button type="button" className="b bp" disabled={props.busy} onClick={() => props.onPay(amount)}>
            {props.busy ? 'Paying…' : `Pay ${rand(price)}`}
          </button>
        </div>
      </div>
    </Popup>
  )
}

function InvoiceRow({ invoice, workspace }: { invoice: Invoice; workspace: string }) {
  return (
    <tr>
      <td className="mut nowrap">{short(invoice.at)}</td>
      <td>
        {invoice.description}
        {invoice.status !== 'paid' && <span className="sub"> · Unpaid</span>}
      </td>
      <td className="num">{rand(invoice.amountCents)}</td>
      <td className="num">
        <button
          className="b bq ib"
          aria-label={`Download invoice ${invoice.number}`}
          onClick={() => save(invoicePdf(invoice, workspace), `bms-invoice-${invoice.number}.pdf`)}
        >
          <Icon name="download" size={15} />
        </button>
      </td>
    </tr>
  )
}
