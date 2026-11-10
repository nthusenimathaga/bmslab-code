import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { KitLink } from '../foundations/KitProvider'

export type BreadcrumbItem = {
  label: string
  /** The page this step leads to. Leave it out on the last item, which is the page being shown. */
  href?: string
}

export type BreadcrumbsProps = {
  /** The path to the current page, from the top down. The last item is the current page. */
  items: BreadcrumbItem[]
  'aria-label'?: string
  className?: string
}

/** The path from the top of the app to the page being shown, each step a link back. */
export function Breadcrumbs({ items, 'aria-label': label = 'Breadcrumb', className }: BreadcrumbsProps) {
  return (
    <nav aria-label={label} className={cn('k-crumbs', className)}>
      <ol>
        {items.map((item, index) => {
          const current = index === items.length - 1
          return (
            <li key={index}>
              {index > 0 && <Icon name="chevron" size={14} />}
              {item.href !== undefined && !current ? (
                <KitLink href={item.href}>{item.label}</KitLink>
              ) : (
                <span aria-current={current ? 'page' : undefined}>{item.label}</span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
