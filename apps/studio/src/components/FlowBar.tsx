import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

type FlowBarProps = { title: string; step: 'brief' | 'plan'; back: ReactNode }

/** The bar across the top of the new-app pages: where the owner is between brief, plan and build. */
export function FlowBar({ title, step, back }: FlowBarProps) {
  return (
    <header className="flow">
      {back}
      <span className="title">{title}</span>
      <ol aria-label="Progress">
        <li className={step === 'brief' ? 'now' : undefined} aria-current={step === 'brief' ? 'step' : undefined}>
          Brief
        </li>
        <li className={`dash${step === 'plan' ? ' done' : ''}`} aria-hidden="true" />
        <li className={step === 'plan' ? 'now' : undefined} aria-current={step === 'plan' ? 'step' : undefined}>
          Plan
        </li>
        <li className="dash" aria-hidden="true" />
        <li>Build</li>
      </ol>
      <Link to="/" className="exit">
        Exit
      </Link>
    </header>
  )
}
