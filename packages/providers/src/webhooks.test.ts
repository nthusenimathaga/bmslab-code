import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bulksmsEvents, fromPayfast, payfastApi, payfastConfirm, payfastForm, payfastNotification, resendEvent } from './index'

/**
 * Each provider's webhook check, against a stored notification in the shape the provider
 * documents. The PayFast and Resend ones were signed outside this code, by the algorithm in
 * each provider's documentation, with PayFast's published sandbox passphrase and a test secret.
 */

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const sandbox = { merchantId: '10000100', merchantKey: '46f0cd694581a', passphrase: 'jt7NOE43FZPn' }

describe('a PayFast notification', () => {
  const body = fixture('payfast-itn.txt')

  it('is read when its signature is PayFast’s', () => {
    expect(payfastNotification(body, sandbox)).toEqual({
      reference: '8d00bf49-e979-4004-228c-08d452b86380',
      paymentId: '1089250',
      complete: true,
      status: 'COMPLETE',
      amountCents: 20000,
      payer: 'Thandi Nkosi',
      merchantId: '10000100',
      token: null,
    })
  })

  it('is refused when anything in it was changed', () => {
    expect(payfastNotification(body.replace('amount_gross=200.00', 'amount_gross=2.00'), sandbox)).toBeNull()
    expect(payfastNotification(body.replace('COMPLETE', 'CANCELLED'), sandbox)).toBeNull()
  })

  it('is refused when it was signed with another passphrase, or is for another merchant', () => {
    expect(payfastNotification(body, { ...sandbox, passphrase: 'not-the-passphrase' })).toBeNull()
    expect(payfastNotification(body, { ...sandbox, merchantId: '10000101' })).toBeNull()
  })

  it('carries the card’s token when the payment saved a card', () => {
    expect(payfastNotification(fixture('payfast-itn-token.txt'), sandbox)?.token).toBe('dc0521d3-55fe-269b-fa00-b647310d760f')
  })

  it('counts as PayFast’s own only from PayFast’s addresses', () => {
    expect(fromPayfast('197.97.145.150')).toBe(true)
    expect(fromPayfast('41.74.179.200')).toBe(true)
    expect(fromPayfast('144.126.193.139')).toBe(true)
    expect(fromPayfast('::ffff:102.216.36.130')).toBe(true)
    expect(fromPayfast('197.97.145.160')).toBe(false)
    expect(fromPayfast('10.42.0.7')).toBe(false)
  })

  it('is confirmed with PayFast, without its signature', async () => {
    const calls: { url: string; body: string }[] = []
    const answer = (text: string) => (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body) })
      return new Response(text)
    }) as typeof fetch
    expect(await payfastConfirm(body, '197.97.145.150', true, answer('VALID'))).toBeNull()
    expect(calls[0]!.url).toBe('https://sandbox.payfast.co.za/eng/query/validate')
    expect(calls[0]!.body).not.toContain('signature')
    expect(await payfastConfirm(body, '197.97.145.150', true, answer('INVALID'))).toMatch(/did not confirm/)
    expect(await payfastConfirm(body, '8.8.8.8', true, answer('VALID'))).toMatch(/not one of PayFast/)
  })
})

describe('sending a payer to PayFast', () => {
  it('signs the form the way PayFast will check it', () => {
    const form = payfastForm(
      sandbox,
      { returnUrl: 'https://salon.apps.localhost/my-bookings', cancelUrl: 'https://salon.apps.localhost/book', notifyUrl: 'https://build.bmslab.localhost/hooks/payfast/abc/test', reference: 'ref-1', amountCents: 5000, itemName: 'Deposit: Wash & blow-dry' },
      true,
    )
    expect(form.action).toBe('https://sandbox.payfast.co.za/eng/process')
    expect(Object.fromEntries(form.fields)).toMatchObject({ merchant_id: '10000100', amount: '50.00', m_payment_id: 'ref-1' })
    // Worked out apart from this code: md5 of the fields in order, PHP-urlencoded, passphrase last.
    expect(form.fields.at(-1)).toEqual(['signature', 'd21d1b372b5380f9b37909e36ef16a14'])
  })

  it('asks for the card to be saved only when told to', () => {
    const base = { returnUrl: 'https://a.test/r', cancelUrl: 'https://a.test/c', notifyUrl: 'https://a.test/n', reference: 'r', amountCents: 0, itemName: 'Card' }
    expect(payfastForm(sandbox, base, true).fields.some(([name]) => name === 'subscription_type')).toBe(false)
    expect(payfastForm(sandbox, { ...base, tokenize: true }, true).fields).toContainEqual(['subscription_type', '2'])
  })
})

describe('charging a saved card', () => {
  it('signs the call with every value sorted by name and reads PayFast’s answer', async () => {
    let seen: { url: string; headers: Record<string, string>; body: Record<string, string> } | null = null
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) as Record<string, string> }
      return Response.json({ code: 200, status: 'success', data: { response: true, message: 'Transaction was successful(00)', pf_payment_id: '1324567' } })
    }) as typeof fetch
    const result = await payfastApi(sandbox, true, fetcher).charge('dc0521d3-55fe-269b-fa00-b647310d760f', { amountCents: 25000, itemName: '500 credits', reference: 'inv-1' })
    expect(result).toEqual({ ok: true, paymentId: '1324567' })
    expect(seen!.url).toBe('https://api.payfast.co.za/subscriptions/dc0521d3-55fe-269b-fa00-b647310d760f/adhoc?testing=true')
    expect(seen!.body).toMatchObject({ amount: '25000', item_name: '500 credits', m_payment_id: 'inv-1' })
    expect(seen!.headers).toMatchObject({ 'merchant-id': '10000100', version: 'v1' })
    expect(seen!.headers.signature).toMatch(/^[0-9a-f]{32}$/)
  })

  it('says why when PayFast refuses', async () => {
    const fetcher = (async () => Response.json({ code: 400, status: 'failed', data: { response: 4, message: 'The subscription is not in a valid state.' } }, { status: 400 })) as typeof fetch
    expect(await payfastApi(sandbox, true, fetcher).charge('t', { amountCents: 100, itemName: 'x', reference: 'r' })).toEqual({ ok: false, reason: 'The subscription is not in a valid state.' })
  })
})

describe('a Resend webhook', () => {
  const { secret, headers, body } = JSON.parse(fixture('resend-bounced.json')) as { secret: string; headers: Record<string, string>; body: string }
  const sent = { id: headers['svix-id'], timestamp: headers['svix-timestamp'], signature: headers['svix-signature'] }
  const now = Number(headers['svix-timestamp']) * 1000 + 2000

  it('is read when its signature is Resend’s', () => {
    expect(resendEvent(body, sent, secret, now)).toEqual({ type: 'bounced', emailId: '56761188-7520-42d8-8898-ff6fc54ce618', to: ['gone@example.co.za'], permanent: true })
  })

  it('is refused when its body was changed, the secret is wrong or a header is missing', () => {
    expect(resendEvent(body.replace('gone@', 'someone@'), sent, secret, now)).toBeNull()
    expect(resendEvent(body, sent, 'whsec_bm90LXRoZS1zZWNyZXQ=', now)).toBeNull()
    expect(resendEvent(body, { ...sent, signature: undefined }, secret, now)).toBeNull()
  })

  it('is refused when it is played back later', () => {
    expect(resendEvent(body, sent, secret, now + 10 * 60 * 1000)).toBeNull()
  })

  it('accepts any one of several signatures, as during a change of secret', () => {
    expect(resendEvent(body, { ...sent, signature: `v1,AAAA ${sent.signature}` }, secret, now)).not.toBeNull()
  })
})

describe('what BulkSMS posts', () => {
  it('gives a reply with the number it came from', () => {
    expect(bulksmsEvents(fixture('bulksms-incoming.json'))).toEqual([{ kind: 'reply', from: '+27825550142', text: 'STOP', sentId: '3219870001' }])
  })

  it('gives each delivery report, with why a text failed', () => {
    expect(bulksmsEvents(fixture('bulksms-status.json'))).toEqual([
      { kind: 'status', id: '3219870001', status: 'delivered', detail: null },
      { kind: 'status', id: '3219870002', status: 'failed', detail: 'HANDSET_ERROR' },
    ])
  })

  it('makes nothing of the empty list BulkSMS sends when a webhook is set up', () => {
    expect(bulksmsEvents('[]')).toEqual([])
  })
})
