import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { DeleteDraft } from '../features/apps/components/DeleteDraft'

type FlowBarProps = { title: string; step: 'brief' | 'design' | 'plan'; back: ReactNode; deletable?: { id: string; name: string } | null }

/**
 * The bar across the top of the new-app pages: where the owner is between brief, design, plan and build.
 * With `deletable`, the owner can also delete the app while it is still a brief or a plan.
 */
export function FlowBar({ title, step, back, deletable }: FlowBarProps) {
  const [deleting, setDeleting] = useState(false)
  return (
    <header className="flow">
      {back}
      <span className="title">{title}</span>
      <ol aria-label="Progress">
        <li className={step === 'brief' ? 'now' : undefined} aria-current={step === 'brief' ? 'step' : undefined}>
          Brief
        </li>
        <li className={`dash${step !== 'brief' ? ' done' : ''}`} aria-hidden="true" />
        <li className={step === 'design' ? 'now' : undefined} aria-current={step === 'design' ? 'step' : undefined}>
          Design
        </li>
        <li className={`dash${step === 'plan' ? ' done' : ''}`} aria-hidden="true" />
        <li className={step === 'plan' ? 'now' : undefined} aria-current={step === 'plan' ? 'step' : undefined}>
          Plan
        </li>
        <li className="dash" aria-hidden="true" />
        <li>Build</li>
      </ol>
      {deletable && (
        <button className="b b-sm bq danger" onClick={() => setDeleting(true)}>
          Delete app
        </button>
      )}
      <Link to="/" className="exit">
        Exit
      </Link>
      {deleting && deletable && <DeleteDraft appId={deletable.id} name={deletable.name} onClose={() => setDeleting(false)} />}
    </header>
  )
}
