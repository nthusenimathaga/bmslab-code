import type { Paid } from '@bms/shared/account'
import type { DomainOffer, Domains, PendingDomain } from '@bms/shared/publish'
import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { ago, rand } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Empty, Head, Waiting } from './parts'

/**
 * The addresses the app is served at: its own, any domain the owner connected or bought, and
 * the private Test address. These belong to the app, so they are the same in Test and in Live.
 */
export function Domain({ appId }: SectionProps) {
  const path = `/apps/${appId}/domains`
  const { data, refusal, reload } = useLoad<Domains>(path)
  const [buying, setBuying] = useState(false)
  const [host, setHost] = useState('')
  const action = useAction()
  const act = (work: () => Promise<unknown>) =>
    action.run(async () => {
      await work()
      await reload()
    })

  if (buying) return <BuyDomain path={path} onDone={() => (setBuying(false), void reload())} />

  const connect = async (e: FormEvent) => {
    e.preventDefault()
    if (await act(() => api(path, { body: { host } }))) setHost('')
  }

  return (
    <>
      <Head title="Web Address">
        {data?.canBuy && data.addresses.length > 0 && (
          <button className="b" onClick={() => setBuying(true)}>
            Buy a web address
          </button>
        )}
      </Head>
      <p className="lead">
        Where customers find your online app. Your app is secured through <Https /> by default.
      </p>
      {!data ? (
        <Waiting refusal={refusal} />
      ) : !data.addresses.length ? (
        <Empty icon="globe" title="No web address yet" text="App not ready yet." />
      ) : (
        <>
          <Problem>{action.error}</Problem>
          <div className="tw" style={{ marginTop: 18 }}>
            <table className="t" data-testid="addresses">
              <thead>
                <tr>
                  <th scope="col">Address</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.addresses.map((a) => (
                  <tr key={a.host}>
                    <td className="strong">
                      {a.host} {a.primary && <span className="tag">Main address</span>}
                    </td>
                    <td className="mut">
                      <Dot tone={a.tone} />
                      {a.status}
                    </td>
                    <td className="acts">
                      {a.kind !== 'test' && a.verified && !a.primary && data.canEdit && (
                        <button
                          className="b bq"
                          disabled={action.busy}
                          onClick={() =>
                            act(() =>
                              api(`${path}/primary`, {
                                method: 'PUT',
                                body: { host: a.host },
                              }),
                            )
                          }
                        >
                          Make main
                        </button>
                      )}
                      {a.primary && a.tone === 'green' && (
                        <a className="b bq" href={a.url} target="_blank" rel="noreferrer">
                          Open
                        </a>
                      )}
                      {a.kind === 'domain' && data.canEdit && (
                        <button className="b bq bad" disabled={action.busy} onClick={() => act(() => api(`${path}?host=${encodeURIComponent(a.host)}`, { method: 'DELETE' }))}>
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.pending.map((p) => (
            <Pending key={p.host} appId={appId} domain={p} busy={action.busy} canEdit={data.canEdit} onCheck={() => act(() => api(`${path}/check`, { body: { host: p.host } }))} />
          ))}

          {data.canEdit && (
            <section style={{ marginTop: 24 }}>
              <h2 className="h2">{data.addresses.some((a) => a.kind === 'domain') ? 'Link another web address' : 'Link a web address you own'}</h2>
              <form className="row" style={{ marginTop: 10, maxWidth: 520 }} onSubmit={connect}>
                <label htmlFor="dom" className="sr">
                  Your web address
                </label>
                <input id="dom" className="in" required placeholder="e.g. www.yourbusiness.co.za" value={host} onChange={(e) => setHost(e.target.value)} />
                <button className="b bp" disabled={action.busy}>
                  Link
                </button>
              </form>
            </section>
          )}
        </>
      )}
    </>
  )
}

/** "https://" as an old browser address bar showed a secure site: a green padlock, a green https and grey slashes. */
function Https() {
  return (
    <span className="https">
      <svg viewBox="0 0 12 14" width="10" height="12" aria-hidden="true">
        <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <rect x="1" y="6" width="10" height="7.5" rx="1.2" fill="currentColor" />
      </svg>
      https<span className="sep">://</span>
    </span>
  )
}

/** A domain that is waiting for its DNS record: the record, and how to add it. */
function Pending({ appId, domain, busy, canEdit, onCheck }: { appId: string; domain: PendingDomain; busy: boolean; canEdit: boolean; onCheck: () => void }) {
  const [copied, setCopied] = useState(false)
  const [asked, setAsked] = useState(false)
  const help = useAction()
  // A help request with the domain already attached, so nothing has to be explained.
  const ask = async () => {
    const message = `Please add the DNS record for ${domain.host} for me: ${domain.record.type} ${domain.record.name} → ${domain.record.value}. I bought ${domain.registrable} elsewhere and am not sure how.`
    if (
      await help.run(() =>
        api('/help', {
          body: {
            topic: 'domain',
            appId,
            domain: domain.host,
            message,
            access: false,
          },
        }),
      )
    )
      setAsked(true)
  }
  const copy = async () => {
    await navigator.clipboard.writeText(domain.record.value).catch(() => undefined)
    setCopied(true)
  }
  return (
    <section className="card" data-testid="pending-domain">
      <div className="row wrap" style={{ alignItems: 'baseline' }}>
        <h2 className="h2">Finish linking {domain.host}</h2>
        <span className="sub" style={{ marginLeft: 'auto' }}>
          {domain.lastCheckedAt ? `Last checked ${ago(domain.lastCheckedAt).toLowerCase()}` : 'Not checked yet'}
        </span>
      </div>
      <ol className="dns-steps">
        <li>Sign in where you bought {domain.registrable}.</li>
        <li>Open its DNS Settings and copy these 3 details across.</li>
        <li>Can take a few hours to update. Come back and press Check again.</li>
      </ol>
      <div className="tw" style={{ marginTop: 14 }}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">Type</th>
              <th scope="col">Name</th>
              <th scope="col">Value</th>
              <th scope="col">
                <span className="sr">Copy</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="mono">{domain.record.type}</td>
              <td className="mono">{domain.record.name}</td>
              <td className="mono">{domain.record.value}</td>
              <td className="acts">
                <button className="b bq ib" aria-label="Copy value" title={copied ? 'Copied' : 'Copy value'} onClick={copy}>
                  <Icon name={copied ? 'check' : 'doc'} size={15} />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="row end" style={{ marginTop: 14 }}>
          {asked ? (
            <span className="sub" role="status" style={{ marginRight: 'auto' }}>
              Sent. We’ll reply on your Help page and by email.
            </span>
          ) : (
            <button className="b bq" style={{ marginRight: 'auto' }} disabled={help.busy} onClick={ask}>
              Ask our team to set this up for me
            </button>
          )}
          <button className="b bp" disabled={busy} onClick={onCheck}>
            <Icon name="reload" size={14} />
            Check again
          </button>
        </div>
      )}
      <Problem>{help.error}</Problem>
    </section>
  )
}

/** Buy a web address: search, add what is free to the order, and it is registered and connected. */
function BuyDomain({ path, onDone }: { path: string; onDone: () => void }) {
  const [query, setQuery] = useState('')
  const [offers, setOffers] = useState<DomainOffer[] | null>(null)
  const [cart, setCart] = useState<string[]>([])
  const action = useAction()
  const chosen = (offers ?? []).filter((o) => cart.includes(o.domain))
  const total = chosen.reduce((sum, o) => sum + o.priceCents, 0)

  const search = async (e: FormEvent) => {
    e.preventDefault()
    await action.run(async () => {
      setOffers(await api<DomainOffer[]>(`${path}/search?q=${encodeURIComponent(query)}`))
      setCart([])
    })
  }
  const buy = async () => {
    await action.run(async () => {
      // Paid on the saved card, or on PayFast's page, after which the domain is registered.
      const result = await api<Paid>(`${path}/buy`, {
        body: { domains: cart },
      })
      if (!result.paid) return window.location.assign(result.redirect)
      onDone()
    })
  }

  return (
    <>
      <button
        className="link small"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontWeight: 400,
        }}
        onClick={onDone}
      >
        <Icon name="chevronLeft" size={14} />
        Web Address
      </button>
      <div className="dh" style={{ marginTop: 8 }}>
        <h1>Buy a web address</h1>
      </div>
      <p className="lead">Registered to your business and linked automatically.</p>
      <form className="row" style={{ marginTop: 18, maxWidth: 560 }} onSubmit={search}>
        <label htmlFor="q" className="sr">
          Search names
        </label>
        <input id="q" className="in" required minLength={2} placeholder="e.g. leratohair" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="b bp" disabled={action.busy}>
          Search
        </button>
      </form>
      <Problem>{action.error}</Problem>
      {offers && (
        <div className="row wrap" style={{ marginTop: 18, gap: 20, alignItems: 'flex-start' }}>
          <ul className="offers" data-testid="offers">
            {offers.map((o) => (
              <li key={o.domain}>
                <span>
                  <b>{o.domain}</b>
                  <small className={o.available ? 'free' : undefined}>
                    <Dot tone={o.available ? 'green' : 'grey'} />
                    {o.available ? 'Available' : 'Taken'}
                  </small>
                </span>
                {o.available && <span className="price">{rand(o.priceCents)} / year</span>}
                {o.available && (
                  <button
                    className={`b${cart.includes(o.domain) ? ' bp' : ''}`}
                    style={{ minWidth: 78 }}
                    aria-pressed={cart.includes(o.domain)}
                    onClick={() => setCart(cart.includes(o.domain) ? cart.filter((d) => d !== o.domain) : [...cart, o.domain])}
                  >
                    {cart.includes(o.domain) ? 'Added' : 'Add'}
                  </button>
                )}
              </li>
            ))}
            {!offers.length && <li className="sub">Type a name of two letters or more.</li>}
          </ul>
          <aside className="card order">
            <h2 className="h2">Your order</h2>
            {!chosen.length && (
              <p className="sub" style={{ marginTop: 10 }}>
                Nothing added yet.
              </p>
            )}
            <ul>
              {chosen.map((o) => (
                <li key={o.domain}>
                  <span>{o.domain} · 1 year</span>
                  <span>{rand(o.priceCents)}</span>
                </li>
              ))}
            </ul>
            <div className="sum">
              <span>Total</span>
              <span>{rand(total)}</span>
            </div>
            <p className="sub" style={{ marginTop: 10, lineHeight: 1.5 }}>
              Renews yearly (we remind you 30 days before).
            </p>
            <button className="b bp" style={{ marginTop: 14, width: '100%', height: 36 }} disabled={!chosen.length || action.busy} onClick={buy}>
              Buy & link
            </button>
          </aside>
        </div>
      )}
    </>
  )
}
