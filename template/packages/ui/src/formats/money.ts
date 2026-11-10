/** Money is held as whole cents, so sums never pick up floating-point errors. */

export const VAT_RATE = 0.15

/** Format cents as rand: a space between thousands and a comma before cents, as in R1 250,00. */
export function formatRand(cents: number, { showCents = true }: { showCents?: boolean } = {}): string {
  const negative = cents < 0
  const abs = Math.abs(Math.round(cents))
  const rands = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const tail = showCents ? `,${String(abs % 100).padStart(2, '0')}` : ''
  return `${negative ? '-' : ''}R${rands}${tail}`
}

/** Read an amount someone typed (R1 250,00 or 1250.5 or 1 250) as cents. Null when it is not an amount. */
export function parseRand(text: string): number | null {
  const cleaned = text.replace(/[Rr\s]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const [rands = '0', fraction = ''] = cleaned.split('.')
  return Number(rands) * 100 + Number(fraction.padEnd(2, '0'))
}

/** The price with 15% VAT added. */
export function addVat(exclusiveCents: number): number {
  return Math.round(exclusiveCents * (1 + VAT_RATE))
}

/** The VAT inside a price that already includes it. */
export function vatPortion(inclusiveCents: number): number {
  return Math.round((inclusiveCents * VAT_RATE) / (1 + VAT_RATE))
}

/** A percentage of an amount, such as a 30% deposit. */
export function percentOf(cents: number, percent: number): number {
  return Math.round((cents * percent) / 100)
}
