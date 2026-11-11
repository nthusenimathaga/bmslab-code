import type { Billing as BillingData, Invoice, Paid } from '@bms/shared/account'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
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
  const [pack, setPack] = useState(billing.packs[0]!.credits)
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()
  const month = new Date().toLocaleDateString('en-ZA', { month: 'long' })
  const most = Math.max(1, ...billing.usage.map((u) => u.credits))

  /** Pay for something: it is paid on the saved card, or the owner goes to PayFast's page. */
  const pay = (path: string, body: object | undefined, done: string) =>
    action.run(async () => {
      setNotice(null)
      const result = await api<Paid>(path, { method: 'POST', body })
      if (!result.paid) return window.location.assign(result.redirect)
      await router.invalidate()
      setNotice(done)
    })

  // Back from PayFast: the payment counts once PayFast has told us, which can take a moment.
  const waiting = paid && !billing.invoices.some((i) => String(i.number) === paid && i.status === 'paid')

  return (
    <div className="page">
      <TopBar me={me} current="billing" />
      <main className="main w-1040">
        <h1>Credits and billing</h1>

        {waiting && (
          <p className="note note-ok" role="status" style={{ marginTop: 16 }}>
            Thank you. Your payment shows here as soon as PayFast confirms it, usually within a minute.{' '}
            <button className="linkish" onClick={() => router.invalidate()}>
              Check now
            </button>
          </p>
        )}
        {billing.due && (
          <div className={`note ${billing.due.paused ? 'note-bad' : 'note-ok'}`} role="alert" style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span>
              {billing.due.paused
                ? 'Building is paused because this month’s plan has not been paid. Your published apps keep running.'
                : `This month’s plan (${rand(billing.due.amountCents)}) could not be charged. Building pauses on ${day(billing.due.pausesOn)} unless it is paid. Your published apps keep running.`}
            </span>
            {billing.canManage && (
              <button className="b bp" style={{ marginLeft: 'auto' }} disabled={action.busy} onClick={() => pay(`/billing/invoices/${billing.due!.invoiceId}/pay`, undefined, 'Paid. Thank you.')}>
                Pay now
              </button>
            )}
          </div>
        )}

        <div className="figures">
          <div>
            <p className="sub">Balance</p>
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
            <p className="sub">Monthly allowance</p>
            <p className="fig">{credits(billing.allowance)}</p>
            <p className="sub">resets {day(billing.resetsOn)}</p>
          </div>
        </div>

        <div className="row" style={{ marginTop: 32, alignItems: 'baseline', justifyContent: 'space-between' }}>
          <h2 className="h2">Top up</h2>
          <span className="sub">Top-up credits don’t expire</span>
        </div>
        <div className="packs" role="radiogroup" aria-label="Top-up pack">
          {billing.packs.map((p) => (
            <button key={p.credits} role="radio" aria-checked={p.credits === pack} onClick={() => setPack(p.credits)}>
              <b>{credits(p.credits)} credits</b>
              <span>{rand(p.priceCents)}</span>
            </button>
          ))}
        </div>
        <div className="row wrap" style={{ marginTop: 12 }}>
          <span className="mut" style={{ fontSize: 13 }}>
            {billing.card.saved ? (
              <>
                Paid with the card PayFast has saved for you
                {billing.card.changeUrl && (
                  <>
                    {' · '}
                    <a href={billing.card.changeUrl}>Change</a>
                  </>
                )}
              </>
            ) : (
              'You pay by card on PayFast’s page. BMS Lab never sees your card number.'
            )}
          </span>
          {billing.canManage ? (
            <button className="b bp" style={{ marginLeft: 'auto' }} disabled={action.busy} onClick={() => pay('/billing/topup', { credits: pack }, `${credits(pack)} credits added.`)}>
              Buy {credits(pack)} credits
            </button>
          ) : (
            <span className="sub" style={{ marginLeft: 'auto' }}>
              Only an owner can buy credits.
            </span>
          )}
        </div>
        <Problem>{action.error}</Problem>
        {notice && (
          <p className="note note-ok" role="status" style={{ marginTop: 12 }}>
            {notice}
          </p>
        )}

        <div className="halves">
          <section>
            <h2 className="h2">Usage by app · {month}</h2>
            {billing.usage.length ? (
              <div className="tw" style={{ marginTop: 10 }}>
                <table className="t" data-testid="usage">
                  <tbody>
                    {billing.usage.map((u) => (
                      <tr key={u.app}>
                        <td style={{ fontWeight: 500 }}>{u.app}</td>
                        <td style={{ width: '40%' }}>
                          <span className="meter">
                            <span style={{ width: `${Math.round((u.credits / most) * 100)}%` }} />
                          </span>
                        </td>
                        <td className="num">{credits(u.credits)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sub" style={{ marginTop: 10 }}>
                No credits used yet this month.
              </p>
            )}
          </section>
          <section>
            <h2 className="h2">Invoices</h2>
            {billing.invoices.length ? (
              <div className="tw" style={{ marginTop: 10 }}>
                <table className="t" data-testid="invoices">
                  <tbody>
                    {billing.invoices.map((i) => (
                      <InvoiceRow key={i.id} invoice={i} workspace={billing.workspace} />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sub" style={{ marginTop: 10 }}>
                Nothing has been charged yet. {billing.plan.priceCents > 0 && `The ${billing.plan.name} plan is ${rand(billing.plan.priceCents)} a month, charged on the 1st.`}
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

function InvoiceRow({ invoice, workspace }: { invoice: Invoice; workspace: string }) {
  return (
    <tr>
      <td className="mut nowrap">{short(invoice.at)}</td>
      <td>
        {invoice.description}
        {invoice.status !== 'paid' && <span className="sub"> · not paid</span>}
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
