import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * PayFast, written from its developer documentation (developers.payfast.co.za).
 *
 * Two things use it. A client app takes payments through the business's own PayFast account,
 * with the keys its owner saved. BMS charges a workspace's saved card through its own
 * account: the first payment sets up a tokenization agreement, and later ones charge that token.
 *
 * A payer is sent to PayFast's page by a form posted from their browser; card details never
 * touch the platform or an app. PayFast then posts a notification (ITN), and only a
 * notification that passes every check here counts as money having moved.
 */

export type PayfastKeys = { merchantId: string; merchantKey: string; passphrase: string }

type Fetch = typeof fetch

const md5 = (text: string) => createHash('md5').update(text).digest('hex')

/** PayFast's encoding: PHP's urlencode, with spaces as + and upper-case escapes. */
const enc = (value: string) =>
  encodeURIComponent(value)
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+')

const signed = (pairs: [string, string][], passphrase: string) =>
  md5([...pairs, ['passphrase', passphrase] as [string, string]].map(([key, value]) => `${key}=${enc(value.trim())}`).join('&'))

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

const hosts = (sandbox: boolean) => ({
  process: `https://${sandbox ? 'sandbox' : 'www'}.payfast.co.za/eng/process`,
  validate: `https://${sandbox ? 'sandbox' : 'www'}.payfast.co.za/eng/query/validate`,
  api: 'https://api.payfast.co.za',
})

export type PayfastCheckout = {
  returnUrl: string
  cancelUrl: string
  notifyUrl: string
  /** Our own id for the payment, which the notification brings back as m_payment_id. */
  reference: string
  amountCents: number
  itemName: string
  /** Save the card for later charges: a tokenization agreement. The amount may then be zero. */
  tokenize?: boolean
}

/**
 * The form that sends a payer to PayFast: where to post it and its fields, signature included.
 * The fields are in the order PayFast's documentation lists them, which is the order it signs in.
 */
export function payfastForm(keys: PayfastKeys, checkout: PayfastCheckout, sandbox: boolean) {
  const pairs: [string, string][] = [
    ['merchant_id', keys.merchantId],
    ['merchant_key', keys.merchantKey],
    ['return_url', checkout.returnUrl],
    ['cancel_url', checkout.cancelUrl],
    ['notify_url', checkout.notifyUrl],
    ['m_payment_id', checkout.reference],
    ['amount', (checkout.amountCents / 100).toFixed(2)],
    ['item_name', itemName(checkout.itemName)],
    ...(checkout.tokenize ? [['subscription_type', '2'] as [string, string]] : []),
  ]
  return { action: hosts(sandbox).process, fields: [...pairs, ['signature', signed(pairs, keys.passphrase)] as [string, string]] }
}

/** PayFast's item name: plain spaces (our figures use no-break ones) and at most 100 characters. */
const itemName = (text: string) => text.replace(/\u00a0/g, ' ').slice(0, 100)

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** A page that posts the form the moment it opens, with a button for a browser that will not. */
export function payfastPage(form: ReturnType<typeof payfastForm>): string {
  const inputs = form.fields.map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Taking you to PayFast</title></head><body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 16px"><p>Taking you to PayFast to pay securely…</p><form id="pay" method="post" action="${escapeHtml(form.action)}">${inputs}<noscript><button>Continue to PayFast</button></noscript></form><script>document.getElementById('pay').submit()</script></body></html>`
}

export type PayfastNotification = {
  /** Our own id, as given at checkout. */
  reference: string
  /** PayFast's id for the payment. */
  paymentId: string
  /** True for COMPLETE, the one status that means the money moved. */
  complete: boolean
  status: string
  amountCents: number
  payer: string
  merchantId: string
  /** The saved card's token, on a tokenization payment. */
  token: string | null
}

/**
 * Read a notification's raw body and check its signature: every field PayFast posted, in the
 * order it posted them, up to the signature. Null when the signature is not PayFast's for these keys.
 */
export function payfastNotification(rawBody: string, keys: PayfastKeys): PayfastNotification | null {
  const decode = (part: string) => decodeURIComponent(part.replace(/\+/g, ' '))
  const pairs: [string, string][] = []
  let signature = ''
  for (const piece of rawBody.split('&')) {
    const cut = piece.indexOf('=')
    if (cut < 0) continue
    let key: string, value: string
    try {
      key = decode(piece.slice(0, cut))
      value = decode(piece.slice(cut + 1))
    } catch {
      return null
    }
    if (key === 'signature') {
      signature = value
      break
    }
    pairs.push([key, value])
  }
  const field = (name: string) => pairs.find(([key]) => key === name)?.[1] ?? ''
  if (!signature || !sameText(signature, signed(pairs, keys.passphrase)) || field('merchant_id') !== keys.merchantId) return null
  return {
    reference: field('m_payment_id'),
    paymentId: field('pf_payment_id'),
    complete: field('payment_status') === 'COMPLETE',
    status: field('payment_status'),
    amountCents: Math.round(Number(field('amount_gross')) * 100),
    payer: [field('name_first'), field('name_last')].filter(Boolean).join(' ') || field('email_address'),
    merchantId: field('merchant_id'),
    token: field('token') || null,
  }
}

/** The addresses PayFast says its notifications come from. */
const sources = ['197.97.145.144/28', '41.74.179.192/27', '102.216.36.0/28', '102.216.36.128/28', '144.126.193.139/32']

const ipNumber = (ip: string) => {
  const parts = ip.replace(/^::ffff:/, '').split('.').map(Number)
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0 : null
}

export function fromPayfast(ip: string): boolean {
  const address = ipNumber(ip)
  if (address === null) return false
  return sources.some((range) => {
    const [base, bits] = range.split('/') as [string, string]
    const mask = bits === '32' ? 0xffffffff : (~0 << (32 - Number(bits))) >>> 0
    return ((address & mask) >>> 0) === ((ipNumber(base)! & mask) >>> 0)
  })
}

/**
 * The two checks that need the network: the notification came from PayFast's own addresses,
 * and PayFast confirms it sent it. Gives the reason when one fails, or null.
 */
export async function payfastConfirm(rawBody: string, ip: string, sandbox: boolean, fetcher: Fetch = fetch): Promise<string | null> {
  if (!fromPayfast(ip)) return `it came from ${ip}, which is not one of PayFast's addresses`
  const cut = rawBody.indexOf('&signature=')
  const res = await fetcher(hosts(sandbox).validate, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: cut < 0 ? rawBody : rawBody.slice(0, cut),
  })
  const answer = (await res.text()).trim()
  return answer === 'VALID' ? null : `PayFast did not confirm it (${answer.slice(0, 40) || res.status})`
}

/** PayFast's API, which signs differently from checkout: every header and body value, sorted by name, passphrase among them. */
export function payfastApi(keys: PayfastKeys, sandbox: boolean, fetcher: Fetch = fetch) {
  async function call(method: 'GET' | 'POST', path: string, body: Record<string, string> = {}) {
    // South African time, which is what PayFast reads a time without an offset as.
    const timestamp = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 19)
    const headers: Record<string, string> = { 'merchant-id': keys.merchantId, version: 'v1', timestamp }
    const all: Record<string, string> = { ...headers, ...body, passphrase: keys.passphrase }
    const signature = md5(
      Object.keys(all)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        .map((key) => `${key}=${enc(all[key]!)}`)
        .join('&'),
    )
    const res = await fetcher(`${hosts(sandbox).api}${path}${sandbox ? '?testing=true' : ''}`, {
      method,
      headers: { ...headers, signature, ...(method === 'POST' && { 'content-type': 'application/json' }) },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    let data: unknown = null
    try {
      data = JSON.parse(text)
    } catch {
      // Ping answers with a bare word.
    }
    return { status: res.status, data: data as { status?: string; data?: { message?: unknown; pf_payment_id?: string | number } } | null }
  }

  return {
    /** Whether PayFast accepts this merchant ID and passphrase. It does not look at the merchant key. */
    async ping(): Promise<boolean> {
      return (await call('GET', '/ping')).status === 200
    },

    /** Charge a saved card. */
    async charge(token: string, charge: { amountCents: number; itemName: string; reference: string }): Promise<{ ok: true; paymentId: string } | { ok: false; reason: string }> {
      const { status, data } = await call('POST', `/subscriptions/${encodeURIComponent(token)}/adhoc`, {
        amount: String(charge.amountCents),
        item_name: itemName(charge.itemName),
        m_payment_id: charge.reference,
        // The answer to this call says whether the card was charged, so no notification is needed as well.
        itn: 'false',
      })
      if (status === 200 && data?.status === 'success' && data.data?.pf_payment_id) return { ok: true, paymentId: String(data.data.pf_payment_id) }
      const message = data?.data?.message
      return { ok: false, reason: typeof message === 'string' && message ? message : `PayFast answered ${status}` }
    },
  }
}

/** Where a payer changes the card behind a token. PayFast has no such page in its sandbox. */
export const payfastCardUpdateUrl = (token: string, returnUrl: string) =>
  `https://www.payfast.co.za/eng/recurring/update/${encodeURIComponent(token)}?return=${encodeURIComponent(returnUrl)}`

/** Whether three values look like PayFast keys at all, for when PayFast itself cannot be asked. */
export const payfastKeysLookRight = (keys: PayfastKeys) => /^\d{6,12}$/.test(keys.merchantId) && /^[a-z0-9]{8,32}$/i.test(keys.merchantKey) && keys.passphrase.length >= 6
