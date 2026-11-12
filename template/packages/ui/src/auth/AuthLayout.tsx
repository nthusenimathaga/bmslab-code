import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { KitLink, useKitTheme } from '../foundations/KitProvider'

export type AuthLayoutProps = {
  /** `split` puts the form beside a brand panel. `centered` puts it in a card in the middle of the page. */
  variant?: 'split' | 'centered'
  /** The business name, written beside the logo and in the line at the foot of the page. */
  brand: string
  /** A logo image. Without it a small square in the accent colour is drawn. */
  logoSrc?: string
  /** Split only: the brand image that fills the side panel. Without it the panel is plain grey. */
  sideImageSrc?: string
  /** Split only: content at the bottom of the side panel, over the image, such as a line about the business. */
  side?: ReactNode
  /** Adds a Privacy link to the line at the foot of the page. */
  privacyHref?: string
  /** Adds a Terms link to the line at the foot of the page. */
  termsHref?: string
  className?: string
  /** The page's form: `SignInForm`, `SignUpForm`, `VerifyOtpForm` or `ForgotPasswordForm`. */
  children: ReactNode
}

/**
 * The full-page frame every sign-in page renders inside. It fills the screen, and on a phone the
 * split variant drops its side panel and becomes one column.
 */
export function AuthLayout({
  variant = 'split',
  brand,
  logoSrc,
  sideImageSrc,
  side,
  privacyHref,
  termsHref,
  className,
  children,
}: AuthLayoutProps) {
  const theme = useKitTheme()
  const mark = logoSrc ?? theme.logo
  const split = variant === 'split'
  const logo = (
    <span className="k-auth-logo">
      {mark ? <img className="k-auth-logo-mark" src={mark} alt="" /> : <span className="k-auth-logo-mark" />}
      {brand}
    </span>
  )
  // The centered card stands alone, as on the board, unless the app has legal pages to link to.
  const footed = split || privacyHref !== undefined || termsHref !== undefined

  return (
    <div className={cn('k-auth', `k-auth--${variant}`, className)}>
      <div className="k-auth-main">
        {split && <header>{logo}</header>}
        <main className="k-auth-body">
          <div className="k-auth-card">
            {!split && logo}
            {children}
          </div>
        </main>
        {footed && (
          <footer className="k-auth-foot">
            © {new Date().getFullYear()} {brand}
            {privacyHref !== undefined && (
              <>
                {' · '}
                <KitLink href={privacyHref}>Privacy</KitLink>
              </>
            )}
            {termsHref !== undefined && (
              <>
                {' · '}
                <KitLink href={termsHref}>Terms</KitLink>
              </>
            )}
          </footer>
        )}
      </div>
      {split && (
        <div className="k-auth-side">
          {sideImageSrc && <img className="k-auth-side-img" src={sideImageSrc} alt="" />}
          {side != null && <div className="k-auth-side-content">{side}</div>}
        </div>
      )}
    </div>
  )
}
