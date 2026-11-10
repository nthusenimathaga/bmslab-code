import { Link, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Me, type Stage } from './api'

/** Small pieces every studio page shares. */

const paths = {
  plus: 'M12 5v14M5 12h14',
  chevronDown: 'm7 10 5 5 5-5',
  chevronRight: 'm9 6 6 6-6 6',
  up: 'M12 19V5M6 11l6-6 6 6',
  clip: 'm21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7',
  check: 'M20 6 9 17l-5-5',
  close: 'M6 6l12 12M18 6 6 18',
  restore: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  laptop: 'M4 5h16v11H4zM2 19h20',
  calendar: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  search: 'm20 20-3.5-3.5M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
}

export function Icon({ name, size = 16, stroke }: { name: keyof typeof paths; size?: number; stroke?: number }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size, strokeWidth: stroke }}>
      <path d={paths[name]} />
    </svg>
  )
}

/** A refusal or failure, said plainly next to what caused it. */
export const Problem = ({ children }: { children: ReactNode }) =>
  children ? (
    <p className="note note-bad" role="alert">
      {children}
    </p>
  ) : null

/**
 * Run something that talks to the API: tracks whether it is still going and what went wrong.
 * `run` resolves to true when it worked.
 */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run, setError }
}

export function initials(person: { name: string | null; email: string }): string {
  const words = (person.name ?? person.email.split('@')[0] ?? '').split(/[\s._-]+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? (words.at(-1)?.[0] ?? '') : '')).toUpperCase() || '?'
}

const day = 24 * 60 * 60 * 1000

/** "4 min ago", "Yesterday", "3 Nov". */
export function ago(when: string | null): string {
  if (!when) return 'Never'
  const then = new Date(when)
  const minutes = Math.floor((Date.now() - then.getTime()) / 60_000)
  if (minutes < 1) return 'Now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} ${minutes < 120 ? 'hour' : 'hours'} ago`
  if (minutes < 2 * 24 * 60 && new Date(Date.now() - day).getDate() === then.getDate()) return 'Yesterday'
  return then.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })
}

export const credits = (n: number) => n.toLocaleString('en-US')

/** What the apps list calls each stage on the way to a first build. */
export const stageLabel: Record<Stage, string> = { brief: 'Draft', plan: 'Draft', approved: 'Plan approved' }

/** Close a menu when the person clicks elsewhere or presses Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  return ref
}

function WorkspaceName({ me }: { me: Me }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  if (!me.workspace) return null
  if (me.workspaces.length < 2) return <span style={{ fontWeight: 500 }}>{me.workspace.name}</span>

  const choose = async (workspaceId: string) => {
    setOpen(false)
    await api('/me/workspace', { body: { workspaceId } })
    await router.navigate({ to: '/' })
    await router.invalidate()
  }
  return (
    <div className="ws" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {me.workspace.name}
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {me.workspaces.map((w) => (
            <button key={w.id} role="menuitem" aria-current={w.id === me.workspace?.id} onClick={() => choose(w.id)}>
              {w.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The bar across the top of Apps, Team and Account. */
export function TopBar({ me, current }: { me: Me; current: 'apps' | 'team' | 'account' }) {
  return (
    <header className="top">
      <Link to="/" aria-label="BMS Lab">
        <img className="logo" src="/logo.png" alt="BMS Lab" />
      </Link>
      <span className="bar" aria-hidden="true" />
      <WorkspaceName me={me} />
      <nav aria-label="Main">
        <Link to="/" className={`nl${current === 'apps' ? ' on' : ''}`} aria-current={current === 'apps' ? 'page' : undefined}>
          Apps
        </Link>
        <Link to="/team" className={`nl${current === 'team' ? ' on' : ''}`} aria-current={current === 'team' ? 'page' : undefined}>
          Team
        </Link>
      </nav>
      {me.credits !== null && (
        <span className="credits" data-testid="credits">
          {credits(me.credits)} credits
        </span>
      )}
      <Link
        to="/account"
        aria-label="Account"
        aria-current={current === 'account' ? 'page' : undefined}
        className={`avatar${current === 'account' ? ' on' : ''}`}
        style={me.credits === null ? { marginLeft: 'auto' } : undefined}
      >
        {initials(me.user)}
      </Link>
    </header>
  )
}

/** The bar across the top of the new-app pages: where the owner is between brief, plan and build. */
export function FlowBar({ title, step, back }: { title: string; step: 'brief' | 'plan'; back: ReactNode }) {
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

export const BackIcon = () => <img src="/icon.png" alt="" />
