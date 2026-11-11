import type { ReactNode } from 'react'

/** A refusal or failure, said plainly next to what caused it. */
export const Problem = ({ children }: { children: ReactNode }) =>
  children ? (
    <p className="note note-bad" role="alert">
      {children}
    </p>
  ) : null
