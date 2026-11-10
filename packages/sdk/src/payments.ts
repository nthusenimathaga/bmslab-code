import { gateway } from './gateway'

export type CheckoutRequest = {
  /** The amount in cents. Always worked out on the server, never taken from the browser. */
  amountCents: number
  /** The app's own reference for what is being paid, such as a booking ID. */
  reference: string
  /** Shown to the payer on the provider's page. */
  description: string
  /** Where the provider sends the payer afterwards. */
  returnUrl: string
  cancelUrl: string
}

export type Checkout = {
  id: string
  /** The provider's hosted page. Redirect the payer here; card details never touch the app. */
  url: string
}

/**
 * Payments go through the business's own provider account (PayFast first). The gateway holds
 * the keys and confirms each payment from the provider's signed notification.
 */
export interface Payments {
  createCheckout(request: CheckoutRequest): Promise<Checkout>
}

export const payments: Payments = {
  async createCheckout(request) {
    const res = await gateway('POST', '/v1/payments/checkout', { json: request })
    return (await res.json()) as Checkout
  },
}
