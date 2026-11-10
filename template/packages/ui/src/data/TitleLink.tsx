import type { ReactNode } from 'react'
import { KitLink } from '../foundations/KitProvider'

/**
 * The title of a card or row. With `href` it becomes the box's one link, stretched over the whole box
 * (the box needs the `k-linked` class); without, it is plain text. Kept inside the data group.
 */
export function TitleLink({ href, children }: { href?: string; children: ReactNode }) {
  if (href === undefined) return <>{children}</>
  return (
    <KitLink href={href} className="k-cover">
      {children}
    </KitLink>
  )
}
