import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'

export type DescriptionItem = {
  /** The name of the field: "Mobile". */
  term: string
  /** Its value. Format amounts, dates and phone numbers with `@app/ui/formats` first. */
  detail: ReactNode
}

export type DescriptionListProps = {
  items: DescriptionItem[]
  className?: string
}

/** The fields of one record as name and value pairs, one per row. Sits inside a card without padding. */
export function DescriptionList({ items, className }: DescriptionListProps) {
  return (
    <dl className={cn('k-dl', className)}>
      {items.map((item) => (
        <div key={item.term}>
          <dt>{item.term}</dt>
          <dd>{item.detail}</dd>
        </div>
      ))}
    </dl>
  )
}
