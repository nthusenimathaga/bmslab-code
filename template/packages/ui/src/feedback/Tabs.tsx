import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'
import { moveForKey, stepIndex } from './stepIndex'

export type TabItem = {
  id: string
  label: string
  /** A small number after the label, such as how many bookings the tab holds. */
  count?: number
  /** The page this tab leads to. Give every tab one and the tabs become links between pages. */
  href?: string
}

export type TabsProps = {
  tabs: TabItem[]
  /** The `id` of the selected tab. */
  value: string
  /** Called with the `id` of the tab that was picked. Not needed when the tabs are links. */
  onChange?: (id: string) => void
  /** The selected tab's content. It is drawn under the tabs and tied to them for screen readers. */
  children?: ReactNode
  /** Only needed with `TabPanel`: the panels use the same value as their `tabsId`. */
  id?: string
  /** Names the set of tabs for screen readers: "Bookings". */
  'aria-label'?: string
  className?: string
}

const tabId = (tabsId: string, tab: string) => `${tabsId}-tab-${tab}`
const panelId = (tabsId: string, tab: string) => `${tabsId}-panel-${tab}`

function TabLabel({ tab }: { tab: TabItem }) {
  return (
    <>
      {tab.label}
      {tab.count !== undefined && <span className="k-count">{tab.count}</span>}
    </>
  )
}

/**
 * Switches between views of one thing. The parent holds which tab is selected. Left and right arrows,
 * Home and End move between tabs. When every tab has an `href` they are links instead, for views that
 * are pages of their own, and the selected one is marked as the current page.
 */
export function Tabs({ tabs, value, onChange, children, id, 'aria-label': label, className }: TabsProps) {
  const generatedId = useId()
  const tabsId = id ?? generatedId

  if (tabs.length > 0 && tabs.every((tab) => tab.href !== undefined)) {
    return (
      <>
        <nav aria-label={label} className={cn('k-tabs', className)}>
          {tabs.map((tab) => (
            <KitLink
              key={tab.id}
              href={tab.href ?? ''}
              className="k-tab"
              aria-current={tab.id === value ? 'page' : undefined}
              onClick={onChange && (() => onChange(tab.id))}
            >
              <TabLabel tab={tab} />
            </KitLink>
          ))}
        </nav>
        {children}
      </>
    )
  }

  // One tab is always reachable with the Tab key, even when `value` matches none of them.
  const reachable = tabs.some((tab) => tab.id === value) ? value : tabs[0]?.id
  // A tab points at its panel only when there is one: the children here, or a TabPanel the `id` promises.
  const hasPanel = children != null || id !== undefined

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const move = moveForKey(event.key, 'horizontal')
    if (!move) return
    event.preventDefault()
    const current = tabs.findIndex((tab) => tab.id === reachable)
    const next = stepIndex(current, tabs.length, move)
    const tab = tabs[next]
    if (!tab) return
    // Moving to a tab selects it, so focus and the selected tab never part ways.
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
    onChange?.(tab.id)
  }

  return (
    <>
      <div role="tablist" aria-label={label} className={cn('k-tabs', className)} onKeyDown={onKeyDown}>
        {tabs.map((tab) => {
          const selected = tab.id === value
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={tabId(tabsId, tab.id)}
              aria-selected={selected}
              aria-controls={selected && hasPanel ? panelId(tabsId, tab.id) : undefined}
              tabIndex={tab.id === reachable ? 0 : -1}
              className="k-tab"
              onClick={() => onChange?.(tab.id)}
            >
              <TabLabel tab={tab} />
            </button>
          )
        })}
      </div>
      {children != null && (
        <TabPanel tabsId={tabsId} tab={value}>
          {children}
        </TabPanel>
      )}
    </>
  )
}

export type TabPanelProps = {
  /** The `id` given to the `Tabs` this panel belongs to. */
  tabsId: string
  /** The `id` of the tab whose content this is. */
  tab: string
  className?: string
  children: ReactNode
}

/**
 * The content of one tab, for when it cannot be passed to `Tabs` as children because it sits elsewhere
 * on the page. Draw it only for the selected tab.
 */
export function TabPanel({ tabsId, tab, className, children }: TabPanelProps) {
  return (
    // Focusable, so the keyboard reaches a panel that has nothing to press in it.
    <div
      role="tabpanel"
      id={panelId(tabsId, tab)}
      aria-labelledby={tabId(tabsId, tab)}
      tabIndex={0}
      className={className}
    >
      {children}
    </div>
  )
}
