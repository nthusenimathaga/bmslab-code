import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { RadioGroup, type RadioOption } from '../atoms/RadioGroup'
import { Alert } from '../feedback/Alert'
import { formatRand } from '../formats/money'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { PageHeader } from '../layouts/PageHeader'

export type CheckoutLine = {
  /** Tells lines with the same name apart. The name is used when left out. */
  id?: string
  name: string
  /** Written after the name as "× 2". */
  quantity?: number
  /** What the whole line costs, in cents, as the server worked it out. */
  amount: number
}

/** A row between the lines and the total: an amount in cents such as a delivery fee, or words such as "Collect". */
export type CheckoutRow = { label: string } & ({ amount: number } | { value: ReactNode })

export type PaymentMethodId = 'card' | 'eft' | 'qr' | 'collection'

/** The ways of paying the design board lists. Pass the ones the business has switched on as `methods`. */
export const paymentMethods: RadioOption<PaymentMethodId>[] = [
  { value: 'card', label: 'Card', description: 'Visa, Mastercard' },
  { value: 'eft', label: 'Instant EFT', description: 'Pay from your banking app' },
  { value: 'qr', label: 'QR code', description: 'SnapScan or Zapper' },
  { value: 'collection', label: 'Pay on collection', description: 'Cash or card in store' },
]

export type CheckoutProps<T extends string = string> = {
  title?: ReactNode
  /** What is being paid for, one line each. */
  lines: CheckoutLine[]
  /** Rows under the lines, such as how the order is delivered. */
  rows?: CheckoutRow[]
  /** The VAT inside the total, in cents. Leave out when the business is not registered for VAT. */
  vat?: number
  /** What will be charged, in cents, VAT included. The server sends it; nothing is added up here. */
  total: number
  /** The ways to pay that the customer may choose from. */
  methods: RadioOption<T>[]
  /** The chosen way to pay, when the parent holds it. Leave out, with `defaultMethod`, to let the page hold it. */
  method?: T
  /** The way to pay chosen at the start. The first one when left out. */
  defaultMethod?: T
  onMethodChange?: (method: T) => void
  /** Called with the chosen way to pay when the pay button is pressed. */
  onPay: (method: T) => void
  /** Shows the pay button as busy while the payment is started, so it is not sent twice. */
  paying?: boolean
  /** Turn off to hold the pay button back, such as while the order is still loading. */
  canPay?: boolean
  /** A payment that failed, in plain words. Shown above the pay button and read out at once. */
  error?: ReactNode
  /** The pay button's text. "Pay" and the total when left out. */
  payLabel?: string
  /** The reassurance under the pay button. */
  note?: ReactNode
  methodsLabel?: string
  summaryTitle?: string
  vatLabel?: string
  totalLabel?: string
  className?: string
}

/**
 * The checkout: the order summary, the choice of how to pay and the pay button. Every amount is
 * in cents and is shown as given. The payment itself happens with the payment provider.
 */
export function Checkout<T extends string = string>({
  title = 'Pay',
  lines,
  rows = [],
  vat,
  total,
  methods,
  method,
  defaultMethod,
  onMethodChange,
  onPay,
  paying = false,
  canPay = true,
  error,
  payLabel = `Pay ${formatRand(total)}`,
  note = 'Payments handled by your payment provider. We never see card numbers.',
  methodsLabel = 'How would you like to pay?',
  summaryTitle = 'Order summary',
  vatLabel = 'incl. VAT',
  totalLabel = 'Total',
  className,
}: CheckoutProps<T>) {
  const summaryId = useId()
  const [held, setHeld] = useState<T | undefined>(defaultMethod ?? methods[0]?.value)
  const chosen = method ?? held

  function choose(next: T) {
    if (method === undefined) setHeld(next)
    onMethodChange?.(next)
  }

  function pay(event: FormEvent) {
    event.preventDefault()
    if (chosen !== undefined && canPay && !paying) onPay(chosen)
  }

  return (
    <div className={cn('k-checkout', className)}>
      <div className="k-checkout-grid">
        <PageHeader className="k-checkout-title" title={title} />

        <section className="k-checkout-summary" aria-labelledby={summaryId}>
          <h2 id={summaryId} className="k-checkout-summary-title">
            {summaryTitle}
          </h2>
          <ul className="k-checkout-lines">
            {lines.map((line) => (
              <li key={line.id ?? line.name}>
                <span>
                  {line.name}
                  {line.quantity !== undefined && ` × ${line.quantity}`}
                </span>
                <span className="k-checkout-amount">{formatRand(line.amount)}</span>
              </li>
            ))}
          </ul>
          <dl className="k-checkout-totals">
            {rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd className="k-checkout-amount">{'amount' in row ? formatRand(row.amount) : row.value}</dd>
              </div>
            ))}
            {vat !== undefined && (
              <div>
                <dt>{vatLabel}</dt>
                <dd className="k-checkout-amount">{formatRand(vat)}</dd>
              </div>
            )}
            <div className="k-checkout-total">
              <dt>{totalLabel}</dt>
              <dd className="k-checkout-amount">{formatRand(total)}</dd>
            </div>
          </dl>
        </section>

        <form className="k-checkout-pay" onSubmit={pay}>
          <RadioGroup
            className="k-checkout-methods"
            label={methodsLabel}
            hideLabel
            options={methods}
            value={chosen}
            onChange={choose}
            disabled={paying}
          />
          {error != null && <Alert tone="danger">{error}</Alert>}
          <Button
            type="submit"
            size="lg"
            className="k-checkout-button"
            loading={paying}
            disabled={chosen === undefined || !canPay}
          >
            {payLabel}
          </Button>
          <p className="k-checkout-note">
            <Icon name="lock" size={14} />
            {note}
          </p>
        </form>
      </div>
    </div>
  )
}
