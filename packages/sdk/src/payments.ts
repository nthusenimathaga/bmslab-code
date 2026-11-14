import { record } from './activity'
import { listen, type PaymentEvent } from './events'
import { gateway } from './gateway'

/** Rand the South African way: R1 234,56, with a no-break space between thousands and a decimal comma. */
const rand = (cents: number) =>
  `R${(cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}`

export type CheckoutRequest = {
  /** The amount in cents. Always worked out on the server, never taken from the browser. */
  amountCents: number
  /** The app's own reference for what is being paid, such as a booking ID. */
  reference: string
  /** Shown to the payer on the provider's page. */
  description: string
  /** Where the provider sends the payer afterwards. Being sent here does not mean they paid. */
  returnUrl: string
  cancelUrl: string
}

export type Checkout = {
  id: string
  /** Redirect the payer here. It leads to the provider's own page; card details never touch the app. */
  url: string
}

export type Payment = Pick<PaymentEvent, 'id' | 'reference' | 'amountCents' | 'payer'> & { status: PaymentEvent['status'] | 'waiting' }

/**
 * Payments go through the business's own provider account (PayFast first). The platform holds
 * the keys and confirms each payment from the provider's signed notification; the app hears
 * about it through onPayment. Until then a payment is waiting, whatever page the payer is on.
 */
export interface Payments {
  createCheckout(request: CheckoutRequest): Promise<Checkout>
  /** What became of a payment, for a page that wants to show it now. */
  find(id: string): Promise<Payment | null>
  /**
   * Run this when the provider has confirmed what became of a payment. It may be called more
   * than once for the same payment, so make it safe to repeat. Needs events.routes registered.
   */
  onPayment(handler: (payment: PaymentEvent) => Promise<void> | void): void
}

export const payments: Payments = {
  async createCheckout(request) {
    const res = await gateway('POST', '/v1/payments/checkout', { json: request })
    return (await res.json()) as Checkout
  },
  async find(id) {
    const res = await gateway('GET', `/v1/payments/${encodeURIComponent(id)}`)
    return res.ok ? ((await res.json()) as Payment) : null
  },
  onPayment(handler) {
    listen('payment', async (payment) => {
      if (payment.status === 'paid') record('payment', `Payment of ${rand(payment.amountCents)} received`)
      await handler(payment)
    })
  },
}
