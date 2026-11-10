import type { ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { LinkButton } from './LinkButton'

export type NotFoundProps = {
  /** The small line above the heading. */
  code?: ReactNode
  title?: ReactNode
  description?: ReactNode
  /** Where the main button leads: the home page, or the booking page of an app that is all about booking. */
  homeHref?: string
  homeLabel?: string
  backLabel?: string
  /** Called by the back button. Left out, it goes back one page in the browser's history. */
  onBack?: () => void
  className?: string
}

function browserBack() {
  window.history.back()
}

/** The app's own "page not found": what happened in plain words, a way back and a way home. */
export function NotFound({
  code = '404',
  title = "We can't find that page",
  description = 'The link may be old or mistyped.',
  homeHref = '/',
  homeLabel = 'Home',
  backLabel = 'Go back',
  onBack = browserBack,
  className,
}: NotFoundProps) {
  return (
    <div className={cn('k-page-message', className)}>
      {code != null && <p className="k-page-message-code">{code}</p>}
      <h1 className="k-h1">{title}</h1>
      {description != null && <p className="k-page-message-text">{description}</p>}
      <div className="k-page-message-actions">
        <Button variant="secondary" onClick={onBack}>
          {backLabel}
        </Button>
        <LinkButton href={homeHref}>{homeLabel}</LinkButton>
      </div>
    </div>
  )
}
