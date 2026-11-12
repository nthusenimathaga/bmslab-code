import { useRef, type MouseEvent, type ReactNode } from 'react'
import { Avatar } from '../atoms/Avatar'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { KitLink, useKitTheme, useLayout, type LayoutName } from '../foundations/KitProvider'
import { ModeSwitch } from './ModeSwitch'
import { ShellMenu } from './ShellMenu'
import { splitTabs } from './tabs'

export type NavItem = {
  label: string
  href: string
  icon: IconName
  /** Marks the page the person is on. */
  current?: boolean
  /** A small number beside the label, such as unread messages. Nothing is drawn for 0. */
  count?: number
}

export type ShellUser = {
  name: string
  /** A quieter second line, such as the person's role. */
  detail?: string
  /** With this the avatar opens a small menu that offers Sign out. */
  onSignOut?: () => void
}

export type AppShellProps = {
  /** The business name, written beside the logo. */
  brand: string
  /** A logo image. Without it a small square in the accent colour is drawn. */
  logoSrc?: string
  /** The app's sections, in order. On a phone the first ones become the bottom tabs. */
  nav: NavItem[]
  /** The signed-in person, drawn as the avatar block. */
  user?: ShellUser
  /** Extra items on the bar, such as a notifications button. */
  actions?: ReactNode
  /**
   * A second column between the navigation and the content: the filters of the icon rail,
   * the list of list-and-detail. On a phone it sits above the content.
   */
  aside?: ReactNode
  className?: string
  /** The page. It scrolls on its own while the navigation stays in place. */
  children: ReactNode
}

const mainId = 'k-main'

/** How a navigation link is drawn: icon and label, label only, icon only, or as a bottom tab. */
type LinkLook = 'full' | 'label' | 'icon' | 'tab'

const lookByLayout: Record<LayoutName, LinkLook> = {
  sidebar: 'full',
  topbar: 'label',
  rail: 'icon',
  split: 'full',
}

const iconSize = { full: 16, icon: 18, tab: 20 } as const

function ShellLink({ item, look }: { item: NavItem; look: LinkLook }) {
  const tab = look === 'tab'
  const iconOnly = look === 'icon'
  const count = item.count || undefined
  return (
    <KitLink
      href={item.href}
      className={cn(
        tab ? 'k-shell-tab' : 'k-nav-a',
        item.current && (tab ? 'k-shell-tab--current' : 'k-nav-a--current'),
      )}
      aria-current={item.current ? 'page' : undefined}
      // An icon on its own says nothing to a screen reader, so the link is named here.
      aria-label={iconOnly ? (count ? `${item.label} (${count})` : item.label) : undefined}
    >
      {look !== 'label' && <Icon name={item.icon} size={iconSize[look]} />}
      {!iconOnly && item.label}
      {count !== undefined && <span className={tab || iconOnly ? 'k-nav-badge' : 'k-nav-count'}>{count}</span>}
    </KitLink>
  )
}

function ShellAccount({ user }: { user: ShellUser }) {
  const { name, detail, onSignOut } = user
  // The name is always written, so it is always read out; the layouts without room for it hide it from view.
  const who = <Avatar name={name} detail={detail} showName className="k-shell-who" />

  if (!onSignOut) return <div className="k-shell-user">{who}</div>
  return (
    <ShellMenu className="k-shell-user" triggerClassName="k-shell-user-btn" trigger={who}>
      {/* For the layouts that show only the avatar. The button has already told a screen reader the name. */}
      <div className="k-shell-menu-head" aria-hidden="true">
        <span className="k-avatar-name">{name}</span>
        {detail && <span className="k-help">{detail}</span>}
      </div>
      <button type="button" className="k-nav-a" onClick={onSignOut}>
        Sign out
      </button>
    </ShellMenu>
  )
}

/**
 * The frame every signed-in page renders inside: brand, navigation, the account and the page.
 * It draws the layout the app's manifest names (sidebar, top bar, icon rail, or list and detail),
 * and below 768 pixels every one of them becomes a top bar with bottom tabs.
 */
export function AppShell({ brand, logoSrc, nav, user, actions, aside, className, children }: AppShellProps) {
  const theme = useKitTheme()
  const logo = logoSrc ?? theme.logo
  const layout = useLayout()
  const main = useRef<HTMLElement>(null)
  const { tabs, more } = splitTabs(nav)

  // The focus is moved by hand, so the address, and with it the app's router, is left alone.
  function skipToContent(event: MouseEvent) {
    event.preventDefault()
    main.current?.focus()
  }

  return (
    <div className={cn('k-shell', `k-shell--${layout}`, className)}>
      <a className="k-shell-skip" href={`#${mainId}`} onClick={skipToContent}>
        Skip to content
      </a>

      <header className="k-shell-bar">
        <span className="k-logo">
          {logo ? <img className="k-logo-mark" src={logo} alt="" /> : <span className="k-logo-mark" />}
          <span className="k-logo-name">{brand}</span>
        </span>
        <nav className="k-shell-nav" aria-label="Main">
          <ul className="k-shell-list">
            {nav.map((item) => (
              <li key={item.href}>
                <ShellLink item={item} look={lookByLayout[layout]} />
              </li>
            ))}
          </ul>
        </nav>
        <div className="k-shell-end">
          <div className="k-shell-actions">
            {actions}
            <ModeSwitch />
          </div>
          {user && <ShellAccount user={user} />}
        </div>
      </header>

      <div className="k-shell-body">
        {aside != null && <aside className="k-shell-aside">{aside}</aside>}
        <main id={mainId} ref={main} tabIndex={-1} className="k-shell-main">
          <div className="k-content">{children}</div>
        </main>
      </div>

      {/* The phone's navigation. Only one of the two navs is ever shown, so both can be called Main. */}
      <nav className="k-shell-tabs" aria-label="Main">
        <ul className="k-shell-list">
          {tabs.map((item) => (
            <li key={item.href}>
              <ShellLink item={item} look="tab" />
            </li>
          ))}
          {more.length > 0 && (
            <li>
              <ShellMenu
                triggerClassName={cn('k-shell-tab', more.some((item) => item.current) && 'k-shell-tab--current')}
                trigger={
                  <>
                    <Icon name="more-horizontal" size={20} />
                    More
                  </>
                }
              >
                <ul className="k-shell-list">
                  {more.map((item) => (
                    <li key={item.href}>
                      <ShellLink item={item} look="full" />
                    </li>
                  ))}
                </ul>
              </ShellMenu>
            </li>
          )}
        </ul>
      </nav>
    </div>
  )
}
