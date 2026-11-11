import type { Invoice } from '@bms/shared/account'
import { PAGE, pdfPage, text } from './pdf'

const amount = (cents: number) => `R ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const date = (at: string) => new Date(at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })

/** An invoice as a one-page PDF: who it is from and for, what was bought, and that it is paid. */
export function invoicePdf(invoice: Invoice, workspace: string): Blob {
  const [left, right] = [56, PAGE.width - 56]
  const rule = (y: number) => `0.85 G 0.5 w ${left} ${y} m ${right} ${y} l S`
  return pdfPage([
    text('BMS Lab', 22, left, 770, { bold: true }),
    text('BMS Venture Labs', 10, left, 752, { grey: 0.4 }),
    text('Invoice', 22, right, 770, { right: true }),
    text(`No. ${invoice.number}`, 10, right, 752, { right: true, grey: 0.4 }),

    text('Billed to', 9, left, 700, { grey: 0.4 }),
    text(workspace, 12, left, 684, { bold: true }),
    text('Date', 9, right, 700, { right: true, grey: 0.4 }),
    text(date(invoice.at), 12, right, 684, { right: true }),

    rule(640),
    text('Description', 9, left, 622, { grey: 0.4 }),
    text('Amount', 9, right, 622, { right: true, grey: 0.4 }),
    rule(612),
    text(invoice.description, 12, left, 590),
    text(amount(invoice.amountCents), 12, right, 590, { right: true }),
    rule(570),
    text('Total', 12, left, 548, { bold: true }),
    text(amount(invoice.amountCents), 12, right, 548, { right: true, bold: true }),

    text(invoice.status === 'paid' ? `Paid by card through PayFast on ${date(invoice.at)}.` : 'Not paid yet.', 10, left, 500, { grey: 0.4 }),
    text('Thank you.', 10, left, 484, { grey: 0.4 }),
    text('build.bmslab.co.za', 9, left, 60, { grey: 0.5 }),
  ])
}

/** Hand a file to the browser to save. */
export function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
