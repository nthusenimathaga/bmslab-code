import { useId, type ReactNode } from 'react'
import { Breadcrumbs, type BreadcrumbItem } from '../feedback/Breadcrumbs'
import { TabPanel, Tabs, type TabItem } from '../feedback/Tabs'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { KitLink } from '../foundations/KitProvider'
import { PageHeader } from '../layouts/PageHeader'

export type DetailPageProps = {
  /** The path to this record, from the top down: Orders, then #2051. The last item is this page. */
  breadcrumbs?: BreadcrumbItem[]
  /** A single link back to the list, for when the path is only one step deep. Drawn when there are no breadcrumbs. */
  back?: { label: string; href: string }
  /** The record's name: "Order #2051". It becomes the page's heading. */
  title: ReactNode
  /** The record's status beside the title, as a `Badge`. */
  status?: ReactNode
  /** A quieter line under the title. */
  description?: ReactNode
  /** Buttons at the right end of the title row: "Print", "Mark collected". */
  actions?: ReactNode
  /** Views of the record, drawn under the title across both columns. Give every tab an `href` to make them links. */
  tabs?: TabItem[]
  /** The `id` of the selected tab. */
  tab?: string
  onTabChange?: (id: string) => void
  /** Names the set of tabs for screen readers. */
  tabsLabel?: string
  /** The side column: a `Card` with the customer, the totals, the dates. It moves under the main column on a phone. */
  aside?: ReactNode
  /** Names the side column for screen readers. */
  asideLabel?: string
  className?: string
  /** The main column: the selected tab's content. */
  children: ReactNode
}

/** A page about one record: where it sits, its name, status and actions, then its content beside a summary. */
export function DetailPage({
  breadcrumbs,
  back,
  title,
  status,
  description,
  actions,
  tabs,
  tab,
  onTabChange,
  tabsLabel = 'Views',
  aside,
  asideLabel = 'Summary',
  className,
  children,
}: DetailPageProps) {
  const tabsId = useId()
  const hasTabs = tabs !== undefined && tabs.length > 0
  const selected = tab ?? tabs?.[0]?.id ?? ''
  // Tabs that are links lead to pages of their own, so there is no panel to tie them to.
  const panel = hasTabs && !tabs.every((item) => item.href !== undefined)

  return (
    <div className={cn('k-page-detail', className)}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <Breadcrumbs items={breadcrumbs} />
      ) : back ? (
        <KitLink href={back.href} className="k-page-detail-back">
          <Icon name="chevron-left" size={14} />
          {back.label}
        </KitLink>
      ) : null}

      <PageHeader
        title={
          status == null ? (
            title
          ) : (
            <>
              {title} <span className="k-page-detail-status">{status}</span>
            </>
          )
        }
        description={description}
        actions={actions}
      />

      {hasTabs && <Tabs id={tabsId} tabs={tabs} value={selected} onChange={onTabChange} aria-label={tabsLabel} />}

      <div className="k-page-detail-body">
        {panel ? (
          <TabPanel tabsId={tabsId} tab={selected} className="k-page-detail-main">
            {children}
          </TabPanel>
        ) : (
          <div className="k-page-detail-main">{children}</div>
        )}
        {aside != null && (
          <aside className="k-page-detail-aside" aria-label={asideLabel}>
            {aside}
          </aside>
        )}
      </div>
    </div>
  )
}
