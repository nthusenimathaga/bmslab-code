import type { ReactNode } from 'react'

/**
 * The frame shared by login and first setup: the logo, the form in the middle and the footer
 * on the left, and a navy panel on the right. Below desktop width only the form shows.
 */
export function AuthShell({ art, foot, children }: { art: ReactNode; foot?: ReactNode; children: ReactNode }) {
  return (
    <div className="split">
      <section className="split-form">
        <a href="https://bmslab.co.za" className="split-logo" aria-label="BMS home">
          <img src="/logo.png" alt="BMS" />
        </a>
        <div className="middle">{children}</div>
        <footer className="split-foot">
          {foot}
          <span>© 2026 BMS Venture Labs (Pty) Ltd</span>
        </footer>
      </section>
      {art}
    </div>
  )
}
