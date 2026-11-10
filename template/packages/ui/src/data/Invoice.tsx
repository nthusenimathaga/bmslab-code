import type { ReactNode } from 'react'
import { VAT_RATE, formatDate, formatPhone, formatRand } from '../formats'
import { cn } from '../foundations/cn'
import { invoiceTotals, lineTotal, type InvoiceLine, type InvoicePayment } from './invoiceTotals'

export type InvoiceParty = {
  name: string
  /** On one line: "14 Mabopane Hwy, Soshanguve, 0152". */
  address?: string
  /** As stored (+27821234567); written the local way. */
  phone?: string
  email?: string
  /** The ten-digit VAT number. On the seller it is what makes this a tax invoice. */
  vatNumber?: string
  /** The CIPC company registration number. */
  registrationNumber?: string
}

export type InvoiceProps = {
  /** The invoice's own number: "INV-0048". */
  number: string
  /** The date of issue. */
  date: string | Date
  /** When payment is due, if there is a date. */
  dueDate?: string | Date
  /**
   * The business sending the invoice. With a `vatNumber` this is a tax invoice and shows 15% VAT;
   * without one the seller is not a VAT vendor, so it is a plain invoice with no VAT.
   */
  seller: InvoiceParty
  /** The client being billed. */
  buyer: InvoiceParty
  lines: InvoiceLine[]
  /**
   * True when the line prices already hold VAT, as shop and salon prices do. False when they are
   * prices before VAT and the 15% goes on top.
   */
  pricesIncludeVat?: boolean
  /** Money already received, each on its own row, taken off the total to give what is due. */
  payments?: InvoicePayment[]
  /** Under the totals: banking details, a thank-you. */
  notes?: ReactNode
  className?: string
}

const vatPercent = Math.round(VAT_RATE * 100)

function contactLine(party: InvoiceParty): string {
  return [party.name, party.phone && formatPhone(party.phone), party.email].filter(Boolean).join(' · ')
}

/**
 * A printable invoice: seller and buyer, line items, subtotal, VAT and total, then any payments
 * and what is still due. Printing a page that holds one prints the invoice alone.
 */
export function Invoice({
  number,
  date,
  dueDate,
  seller,
  buyer,
  lines,
  pricesIncludeVat = true,
  payments = [],
  notes,
  className,
}: InvoiceProps) {
  const isTaxInvoice = Boolean(seller.vatNumber)
  const kind = isTaxInvoice ? 'Tax invoice' : 'Invoice'
  const totals = invoiceTotals(lines, {
    vat: !isTaxInvoice ? 'none' : pricesIncludeVat ? 'included' : 'added',
    payments,
  })
  const sellerLines = [
    seller.address,
    [seller.phone && formatPhone(seller.phone), seller.email].filter(Boolean).join(' · '),
    seller.vatNumber && `VAT ${seller.vatNumber}`,
    seller.registrationNumber && `Reg ${seller.registrationNumber}`,
  ].filter(Boolean)
  const buyerLines = [buyer.address, buyer.vatNumber && `VAT ${buyer.vatNumber}`].filter(Boolean)

  return (
    <article className={cn('k-card', 'k-invoice', className)} aria-label={`${kind} ${number}`}>
      <div className="k-invoice-head">
        <div>
          <p className="k-invoice-seller">{seller.name}</p>
          {sellerLines.length > 0 && (
            <p className="k-invoice-small">
              {sellerLines.map((line, index) => (
                <span key={index}>
                  {index > 0 && <br />}
                  {line}
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="k-invoice-meta">
          <p className="k-invoice-kind">{kind}</p>
          <p className="k-invoice-no">{number}</p>
          <p className="k-invoice-date">{formatDate(date)}</p>
          {dueDate !== undefined && <p className="k-invoice-date">Due {formatDate(dueDate)}</p>}
        </div>
      </div>

      <p className="k-invoice-label">Bill to</p>
      <p className="k-invoice-buyer">{contactLine(buyer)}</p>
      {buyerLines.length > 0 && <p className="k-invoice-small">{buyerLines.join(' · ')}</p>}

      <div className="k-table-scroll k-invoice-lines">
        <table className="k-table k-table--plain">
          <caption className="k-sr">Items</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="k-table-end">
                Qty
              </th>
              <th scope="col" className="k-table-end">
                Price
              </th>
              <th scope="col" className="k-table-end">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td>{line.description}</td>
                <td className="k-table-end">{line.quantity}</td>
                <td className="k-table-end">{formatRand(line.unitPrice)}</td>
                <td className="k-table-end">{formatRand(lineTotal(line))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="k-totals">
        {isTaxInvoice && (
          <>
            <div>
              <dt>{pricesIncludeVat ? 'Subtotal (excl. VAT)' : 'Subtotal'}</dt>
              <dd>{formatRand(totals.subtotal)}</dd>
            </div>
            <div>
              <dt>VAT {vatPercent}%</dt>
              <dd>{formatRand(totals.vat)}</dd>
            </div>
          </>
        )}
        <div className={payments.length === 0 ? 'k-totals-last' : undefined}>
          <dt>Total</dt>
          <dd>{formatRand(totals.total)}</dd>
        </div>
        {payments.map((payment, index) => (
          <div key={index}>
            <dt>{payment.label}</dt>
            <dd>{formatRand(-payment.amount)}</dd>
          </div>
        ))}
        {payments.length > 0 && (
          <div className="k-totals-last">
            <dt>Due</dt>
            <dd>{formatRand(totals.due)}</dd>
          </div>
        )}
      </dl>

      {notes != null && <div className="k-invoice-note">{notes}</div>}
    </article>
  )
}
