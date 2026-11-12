import type { Env } from '@bms/shared/dashboard'
import type { ReactNode } from 'react'
import { Icon, type IconName } from '../../../components/Icon'
import type { ApiError } from '../../../lib/api'

/** The heading of a dashboard section: its name, whose data it is, and what can be done. */
export function Head(props: { title: string; env?: Env; children?: ReactNode }) {
  return (
    <div className="dh">
      <h1>{props.title}</h1>
      {props.env && <span className={`tag ${props.env}`}>{props.env === 'live' ? 'Online data' : 'Test data'}</span>}
      {props.children && <span className="acts">{props.children}</span>}
    </div>
  )
}

/** A coloured dot before a status. */
export const Dot = ({ tone }: { tone: 'green' | 'orange' | 'red' | 'navy' | 'grey' }) => <span className={`dot ${tone === 'grey' ? '' : tone}`} />

/** What a section shows while it is being read, or when the API declined to answer. */
export function Waiting({ refusal }: { refusal: ApiError | null }) {
  return <p className="quiet">{refusal ? refusal.message : 'Loading…'}</p>
}

/** A section with nothing in it yet: an icon, what is missing, and a short line on why. */
export function Empty(props: { icon: IconName; title: string; text?: string }) {
  return (
    <div className="blank">
      <span className="glyph">
        <Icon name={props.icon} size={20} />
      </span>
      <b>{props.title}</b>
      {props.text && <span>{props.text}</span>}
    </div>
  )
}

/** In Live nothing can be changed, so the button that would change it says so instead. */
export function ViewOnly() {
  return (
    <span className="view-only" aria-disabled="true" title="Editing is off in Online mode">
      <Icon name="lock" size={12} stroke={2.2} />
      View only
    </span>
  )
}

/** A search box. */
export function Search(props: { label: string; placeholder?: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="find">
      <Icon name="search" size={14} />
      <span className="sr">{props.label}</span>
      <input type="search" placeholder={props.placeholder ?? 'Search'} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  )
}

/** A row of choices where one is on, as a segmented control. */
export function Segments<T extends string>(props: { label: string; options: { id: T; label: ReactNode }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div className="sgs" role="tablist" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === props.value} onClick={() => props.onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A row of choices where one is on, as underlined tabs. */
export function Tabs<T extends string>(props: { label: string; options: { id: T; label: ReactNode }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div className="tabs" role="tablist" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === props.value} onClick={() => props.onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
