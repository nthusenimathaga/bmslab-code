import { useRef, type MouseEvent, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { KitLink, useKitTheme } from '../foundations/KitProvider'
import { ModeSwitch } from '../layouts/ModeSwitch'

export type PublicShellProps = {
  /** The business name, written beside the logo. It links to the home page. */
  brand: string
  /** A logo image. Without it a small square in the accent colour is drawn. */
  logoSrc?: string
  /** Where the brand leads. */
  homeHref?: string
  /** The right end of the bar: a few links, a button such as "Book now". They wrap under the brand on a phone. */
  actions?: ReactNode
  /** A strip under the page: the address, a privacy link, the year. */
  footer?: ReactNode
  /**
   * How wide the page is on a big screen. `wide` suits a home page or a checkout; `narrow` keeps
   * the whole page in one phone-sized column, for a booking flow.
   */
  width?: 'narrow' | 'wide'
  /** What the link that jumps past the bar is called. Only keyboard and screen reader users meet it. */
  skipLabel?: string
  className?: string
  /** The page. */
  children: ReactNode
}

const mainId = 'k-main'

/**
 * The frame for every page the public sees without signing in: the bar with the brand, the page
 * and an optional footer. It is at least as tall as the screen, and the page scrolls as a whole.
 */
export function PublicShell({
  brand,
  logoSrc,
  homeHref = '/',
  actions,
  footer,
  width = 'wide',
  skipLabel = 'Skip to content',
  className,
  children,
}: PublicShellProps) {
  const theme = useKitTheme()
  const logo = logoSrc ?? theme.logo
  const main = useRef<HTMLElement>(null)

  // The focus is moved by hand, so the address, and with it the app's router, is left alone.
  function skipToContent(event: MouseEvent) {
    event.preventDefault()
    main.current?.focus()
  }

  return (
    <div className={cn('k-public', `k-public--${width}`, className)}>
      <a className="k-shell-skip" href={`#${mainId}`} onClick={skipToContent}>
        {skipLabel}
      </a>

      <div className="k-public-column">
        <header className="k-public-bar">
          <KitLink href={homeHref} className="k-logo k-public-brand">
            {logo ? <img className="k-logo-mark" src={logo} alt="" /> : <span className="k-logo-mark" />}
            <span className="k-logo-name">{brand}</span>
          </KitLink>
          <div className="k-public-actions">
            {actions}
            <ModeSwitch />
          </div>
        </header>

        <main id={mainId} ref={main} tabIndex={-1} className="k-public-main">
          <div className="k-public-content">{children}</div>
        </main>

        {footer != null && <footer className="k-public-footer">{footer}</footer>}
      </div>
    </div>
  )
}
