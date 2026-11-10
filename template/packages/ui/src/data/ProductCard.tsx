import type { ReactNode } from 'react'
import { formatRand } from '../formats'
import { cn } from '../foundations/cn'
import { TitleLink } from './TitleLink'

export type ProductCardProps = {
  name: string
  /** What the customer pays, in cents, VAT included. */
  price: number
  /** The photo's address. Without one a striped placeholder is drawn. */
  image?: string
  /** Describes the photo for screen readers. Leave out when the name says it all. */
  imageAlt?: string
  /** A quiet line under the name: "250 ml · 14 in stock". */
  meta?: ReactNode
  /** Makes the whole card a link to the product's page. */
  href?: string
  /** The button beside the price, such as `<Button size="sm">Add to cart</Button>`. */
  action?: ReactNode
  className?: string
}

/** A product for sale: photo, name, a line of detail, the price and one action. */
export function ProductCard({ name, price, image, imageAlt = '', meta, href, action, className }: ProductCardProps) {
  return (
    <div className={cn('k-card', 'k-product', href !== undefined && 'k-linked', className)}>
      <div className="k-product-media">{image && <img src={image} alt={imageAlt} loading="lazy" />}</div>
      <div className="k-product-body">
        <p className="k-product-name">
          <TitleLink href={href}>{name}</TitleLink>
        </p>
        {meta != null && <p className="k-product-meta">{meta}</p>}
        <div className="k-product-foot">
          <span className="k-price">{formatRand(price)}</span>
          {action != null && <span className="k-above">{action}</span>}
        </div>
      </div>
    </div>
  )
}
