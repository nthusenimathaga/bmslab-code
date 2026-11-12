import type { ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { Alert } from '../feedback/Alert'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'

export type PrivacyRequest = 'copy' | 'delete'

export type PrivacyNoticeProps = {
  /** The business the notice belongs to. */
  business: string
  /**
   * The notice as the owner wrote it: paragraphs with an empty line between them. A paragraph's
   * first line is drawn as its heading when more lines follow it. Null while there is none yet.
   */
  notice: string | null
  /** Whether the visitor is signed in. Only then can they ask about their own data. */
  signedIn: boolean
  /** Where a visitor who is not signed in is sent to sign in. Left out, the requests are not offered. */
  signInHref?: string
  /** Called when the visitor asks for a copy of their data, or for it to be deleted. */
  onRequest: (kind: PrivacyRequest) => void
  /** The request that has been sent, so the page can say so. */
  sent?: PrivacyRequest | null
  /** True while a request is on its way. */
  loading?: boolean
  /** Why a request could not be sent. */
  error?: ReactNode
  className?: string
}

/**
 * The app's privacy notice, as POPIA asks for, with the two requests the law gives every
 * person: a copy of what is held about them, and its deletion. The requests go to the
 * business's owner, who answers them.
 */
export function PrivacyNotice({ business, notice, signedIn, signInHref, onRequest, sent, loading = false, error, className }: PrivacyNoticeProps) {
  const parts = (notice ?? '').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
  return (
    <article className={cn('k-privacy', className)}>
      <h1 className="k-h1">Privacy notice</h1>
      <p className="k-privacy-by">{business}</p>
      {parts.length === 0 && <p className="k-privacy-text">{business} has not published its privacy notice yet.</p>}
      {parts.map((part) => {
        const [first, ...rest] = part.split('\n')
        return rest.length ? (
          <section key={part}>
            <h2 className="k-privacy-heading">{first}</h2>
            <p className="k-privacy-text">{rest.join('\n')}</p>
          </section>
        ) : (
          <p key={part} className="k-privacy-text">
            {first}
          </p>
        )
      })}

      <section className="k-privacy-requests">
        <h2 className="k-privacy-heading">Your information</h2>
        {sent ? (
          <Alert tone="success" title={sent === 'copy' ? 'We have your request for a copy' : 'We have your request to delete your information'}>
            {business} will answer you.
          </Alert>
        ) : signedIn ? (
          <>
            <p className="k-privacy-text">You can ask {business} for a copy of what it holds about you, or to delete it.</p>
            {error != null && <Alert tone="danger">{error}</Alert>}
            <div className="k-privacy-actions">
              <Button variant="secondary" loading={loading} onClick={() => onRequest('copy')}>
                Ask for a copy
              </Button>
              <Button variant="secondary" loading={loading} onClick={() => onRequest('delete')}>
                Ask to delete it
              </Button>
            </div>
          </>
        ) : signInHref !== undefined ? (
          <p className="k-privacy-text">
            <KitLink href={signInHref}>Sign in</KitLink> to ask for a copy of what {business} holds about you, or to have it deleted.
          </p>
        ) : (
          <p className="k-privacy-text">Contact {business} to ask for a copy of what it holds about you, or to have it deleted.</p>
        )}
      </section>
    </article>
  )
}
