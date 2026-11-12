import type { Billing as BillingData, Invoice, Paid } from '@bms/shared/account'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
import { Tabs } from '../features/dashboard/components/parts'
import { Popup } from '../features/workspace/components/Popup'
import { api } from '../lib/api'
import { credits, rand } from '../lib/format'
import { useAction } from '../lib/hooks'
import { invoicePdf, save } from '../lib/invoice'

type Search = { paid?: string }

export const Route = createFileRoute('/_app/billing')({
  validateSearch: (search): Search => ({ ...(typeof search.paid === 'string' || typeof search.paid === 'number' ? { paid: String(search.paid) } : {}) }),
  loader: () => api<BillingData>('/billing'),
  component: Billing,
})

const day = (date: string, year = false) => new Date(date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) })
const short = (date: string) => new Date(date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })

function Billing() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const { paid } = Route.useSearch()
  const billing = Route.useLoaderData()
  const [topping, setTopping] = useState(false)
  // The bundle ticked in Top up: the middle one to start with.
  const [pick, setPick] = useState<number | null>(null)
  const picked = billing.packs.find((p) => p.credits === pick) ?? billing.packs[Math.floor((billing.packs.length - 1) / 2)]
  const [tab, setTab] = useState<'usage' | 'invoices'>('usage')
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()
  const month = new Date().toLocaleDateString('en-ZA', { month: 'long' })
  const most = Math.max(1, ...billing.usage.map((u) => u.credits))
  const showing = billing.usage.length ? tab : 'invoices'

  /** Pay for something: it is paid on the saved card, or the owner goes to PayFast's page. */
  const pay = (path: string, body: object | undefined, done: string) =>
    action.run(async () => {
      setNotice(null)
      const result = await api<Paid>(path, { method: 'POST', body })
      if (!result.paid) return window.location.assign(result.redirect)
      await router.invalidate()
      setTopping(false)
      setNotice(done)
    })

  // Back from PayFast: the payment counts once PayFast has told us, which can take a moment.
  const waiting = paid && !billing.invoices.some((i) => String(i.number) === paid && i.status === 'paid')

  return (
    <div className="page">
      <TopBar me={me} current="billing" />
      <div className="scroll">
        <main className="main w-1040">
          <div className="row between wrap">
            <h1>Credits & Billing</h1>
            {billing.canManage ? (
              <button className="b bp" onClick={() => setTopping(true)}>
                <Icon name="plus" size={15} stroke={2} />
                Top up
              </button>
            ) : (
              <span className="sub">Only an Owner can buy credits.</span>
            )}
          </div>

          {waiting && (
            <p className="note note-ok" role="status" style={{ marginTop: 16 }}>
              Thank you. Your payment shows here as soon as PayFast confirms it, usually within a minute.{' '}
              <button className="linkish" onClick={() => router.invalidate()}>
                Check payment
              </button>
            </p>
          )}
          {billing.due && (
            <div className={`note ${billing.due.paused ? 'note-bad' : 'note-ok'}`} role="alert" style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
              <span>
                {billing.due.paused
                  ? 'Building paused until this month’s package is paid. Your online apps keep running.'
                  : `Monthly payment (${rand(billing.due.amountCents)}) failed. Pay before  ${day(billing.due.pausesOn)}  or building pauses (your online apps stay open).`}
              </span>
              {billing.canManage && (
                <button className="b bp" style={{ marginLeft: 'auto' }} disabled={action.busy} onClick={() => pay(`/billing/invoices/${billing.due!.invoiceId}/pay`, undefined, 'Paid. Thank you!')}>
                  Pay now
                </button>
              )}
            </div>
          )}
          {!topping && <Problem>{action.error}</Problem>}
          {notice && (
            <p className="note note-ok" role="status" style={{ marginTop: 16 }}>
              {notice}
            </p>
          )}

          <div className="figures">
            <div>
              <p className="sub">Credits Left</p>
              <p className="fig" data-testid="balance">
                {credits(billing.balance)}
              </p>
              <p className="sub">credits</p>
            </div>
            <div>
              <p className="sub">Used in {month}</p>
              <p className="fig">{credits(billing.used)}</p>
              <p className="sub">
                across {billing.usage.length} {billing.usage.length === 1 ? 'app' : 'apps'}
              </p>
            </div>
            <div>
              <p className="sub">Monthly Credits</p>
              <p className="fig">{credits(billing.allowance)}</p>
              <p className="sub">resets {day(billing.resetsOn)}</p>
            </div>
          </div>

          {billing.usage.length ? (
            <Tabs
              label="Usage & invoices"
              options={[
                { id: 'usage', label: `Usage · ${month}` },
                { id: 'invoices', label: 'Invoices' },
              ]}
              value={showing}
              onPick={setTab}
            />
          ) : (
            <h2 className="h2" style={{ marginTop: 36 }}>
              Invoices
            </h2>
          )}

          <div style={{ marginTop: 14 }}>
            {showing === 'usage' ? (
              <ul className="usage" data-testid="usage">
                {billing.usage.map((u) => (
                  <li key={u.app}>
                    <span className="letter">{u.app.slice(0, 1).toUpperCase()}</span>
                    <div>
                      <div className="row between">
                        <b>{u.app}</b>
                        <span>
                          <b>{credits(u.credits)}</b> <span className="sub">credits · {Math.round((u.credits / Math.max(1, billing.used)) * 100)}% of all use</span>
                        </span>
                      </div>
                      <span className="track">
                        <span style={{ width: `${Math.max(2, Math.round((u.credits / most) * 100))}%` }} />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : billing.invoices.length ? (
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
              <p className="sub">
                Nothing has been charged yet. {billing.plan.priceCents > 0 && `The ${billing.plan.name} plan is ${rand(billing.plan.priceCents)} a month, charged on the 1st.`}
              </p>
            )}
          </div>
        </main>
      </div>

      {topping && (
        <Popup title="Top up credits" wide onClose={() => setTopping(false)}>
          <div className="packs" role="radiogroup" aria-label="Credit bundles">
            {billing.packs.map((p) => {
              const first = billing.packs[0]!
              const saving = Math.round((1 - p.priceCents / p.credits / (first.priceCents / first.credits)) * 100)
              const on = picked?.credits === p.credits
              return (
                <button key={p.credits} type="button" role="radio" aria-checked={on} className="pack" disabled={action.busy} onClick={() => setPick(p.credits)}>
                  <span className="dot">{on && <Icon name="check" size={12} stroke={3} />}</span>
                  <span className="amt">{credits(p.credits)}</span>
                  <span className="unit">credits</span>
                  <span className="cost">{rand(p.priceCents)}</span>
                  <span className="rate">
                    {rand(Math.round(p.priceCents / p.credits))} a credit
                    {saving > 0 && <span className="save">Save {saving}%</span>}
                  </span>
                </button>
              )
            })}
          </div>
          <Problem>{action.error}</Problem>
          <div className="pay-foot">
            <p className="secure">
              <Icon name="lock" size={15} />
              <span>
                Secure payments are powered by{' '}
                <a href="https://payfast.io" target="_blank" rel="noreferrer">
                  PayFast
                </a>
                {billing.card.saved && billing.card.changeUrl && (
                  <>
                    {' · '}
                    <a href={billing.card.changeUrl}>Change card</a>
                  </>
                )}
              </span>
            </p>
            <div className="row">
              <button type="button" className="b" onClick={() => setTopping(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="b bp"
                disabled={action.busy || !picked}
                onClick={() => picked && pay('/billing/topup', { credits: picked.credits }, `${credits(picked.credits)} credits added.`)}
              >
                {action.busy ? 'Paying…' : picked ? `Pay ${rand(picked.priceCents)}` : 'Pay'}
              </button>
            </div>
          </div>
        </Popup>
      )}
    </div>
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
        <button className="b bq ib" aria-label={`Download invoice ${invoice.number}`} onClick={() => save(invoicePdf(invoice, workspace), `bms-lab-invoice-${invoice.number}.pdf`)}>
          <Icon name="download" size={15} />
        </button>
      </td>
    </tr>
  )
}
