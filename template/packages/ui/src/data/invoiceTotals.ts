import { addVat, vatPortion } from '../formats'

export type InvoiceLine = {
  description: string
  quantity: number
  /** The price of one, in cents. */
  unitPrice: number
}

export type InvoicePayment = {
  /** How the payment is named on the invoice: "Deposit paid". */
  label: string
  /** In cents. */
  amount: number
}

/**
 * How VAT relates to the line prices: `included` when the prices already hold it, `added` when it
 * goes on top, `none` when the seller is not a VAT vendor.
 */
export type InvoiceVat = 'included' | 'added' | 'none'

export type InvoiceTotals = {
  /** The lines before VAT. */
  subtotal: number
  vat: number
  /** Subtotal plus VAT. */
  total: number
  /** What is still owed once the payments are taken off. */
  due: number
}

/** Quantity times unit price, in whole cents. */
export function lineTotal(line: InvoiceLine): number {
  return Math.round(line.quantity * line.unitPrice)
}

/** Every amount at the foot of an invoice, in cents. VAT is worked out once, on the sum of the lines. */
export function invoiceTotals(
  lines: readonly InvoiceLine[],
  { vat = 'included', payments = [] }: { vat?: InvoiceVat; payments?: readonly InvoicePayment[] } = {},
): InvoiceTotals {
  const lineSum = lines.reduce((sum, line) => sum + lineTotal(line), 0)
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0)

  let total = lineSum
  let vatAmount = 0
  if (vat === 'included') vatAmount = vatPortion(lineSum)
  if (vat === 'added') {
    total = addVat(lineSum)
    vatAmount = total - lineSum
  }
  return { subtotal: total - vatAmount, vat: vatAmount, total, due: total - paid }
}
