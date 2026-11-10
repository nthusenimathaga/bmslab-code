import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'

export type PageHeaderProps = {
  /** The page's name. It becomes the page's one top-level heading. */
  title: ReactNode
  /** A quieter line under the title. */
  description?: ReactNode
  /** Buttons at the right end of the row. On a narrow screen they wrap under the title. */
  actions?: ReactNode
  className?: string
}

/** The title row at the top of a page's content. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('k-page-header', className)}>
      <div className="k-page-header-text">
        <h1 className="k-page-title">{title}</h1>
        {description != null && <p className="k-page-desc">{description}</p>}
      </div>
      {actions != null && <div className="k-page-header-actions">{actions}</div>}
    </header>
  )
}
