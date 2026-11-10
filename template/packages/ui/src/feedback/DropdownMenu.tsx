import {
  cloneElement,
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { placeMenu } from './placeMenu'
import { moveForKey, stepIndex } from './stepIndex'

export type MenuItem = {
  label: string
  icon?: IconName
  onSelect: () => void
  /** Drawn in the danger colour, for an action such as Delete. */
  danger?: boolean
  disabled?: boolean
  /** A one-key hint at the end of the row, such as "E". While the menu is open, that key picks the item. */
  shortcut?: string
  /** Draws a line above the item, to set a group apart. */
  separator?: boolean
}

/** What the menu sets on its trigger. `Button` passes all of it to the element it draws. */
type TriggerProps = {
  id?: string
  onClick?: (event: MouseEvent<HTMLElement>) => void
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void
  'aria-haspopup'?: 'menu'
  'aria-expanded'?: boolean
  'aria-controls'?: string
}

export type DropdownMenuProps = {
  /** The button that opens the menu. The menu adds the click, the keys and the ARIA attributes to it. */
  trigger: ReactElement<TriggerProps>
  items: MenuItem[]
  /** Which edge of the trigger the menu lines up with. */
  align?: 'start' | 'end'
  /** Added to the wrapper around the trigger. */
  className?: string
}

function enabledOptions(menu: HTMLElement): HTMLElement[] {
  return Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'))
}

/**
 * A list of actions that opens from a button. Arrow keys, Home and End move through it, Escape or a
 * click elsewhere closes it, and focus goes back to the button afterwards.
 */
export function DropdownMenu({ trigger, items, align = 'start', className }: DropdownMenuProps) {
  const id = useId()
  const triggerId = trigger.props.id ?? `${id}-trigger`
  const menuId = `${id}-menu`
  const wrapRef = useRef<HTMLSpanElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Closed, or open with focus starting on the first or the last item.
  const [open, setOpen] = useState<false | 'first' | 'last'>(false)

  function close(returnFocus: boolean) {
    setOpen(false)
    if (returnFocus) document.getElementById(triggerId)?.focus()
  }

  function select(item: MenuItem) {
    // Focus goes back first, so a dialog the action opens returns it to the trigger when it closes.
    close(true)
    item.onSelect()
  }

  // Place the menu and move focus into it before the browser paints.
  useLayoutEffect(() => {
    const menu = menuRef.current
    const anchor = document.getElementById(triggerId) ?? wrapRef.current
    if (!open || !menu || !anchor) return
    // The menu sits at the screen's corner until placed. If it is found elsewhere, an ancestor is
    // shifting it (a transform or a container query does that), and that shift is taken off below.
    menu.style.left = '0px'
    menu.style.top = '0px'
    const origin = menu.getBoundingClientRect()
    const screen = { width: window.innerWidth, height: window.innerHeight }
    const spot = placeMenu(anchor.getBoundingClientRect(), origin, screen, align)
    menu.style.left = `${spot.left - origin.left}px`
    menu.style.top = `${spot.top - origin.top}px`

    const options = enabledOptions(menu)
    const first = open === 'last' ? options.at(-1) : options[0]
    ;(first ?? menu).focus({ preventScroll: true })
  }, [open, align, triggerId])

  // The menu does not follow its trigger around, so anything that moves the page closes it.
  useEffect(() => {
    if (!open) return
    const shut = () => setOpen(false)
    const pressedOutside = (event: Event) => {
      if (!wrapRef.current?.contains(event.target as Node)) shut()
    }
    const scrolledOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) shut()
    }
    document.addEventListener('pointerdown', pressedOutside, true)
    window.addEventListener('scroll', scrolledOutside, true)
    window.addEventListener('resize', shut)
    return () => {
      document.removeEventListener('pointerdown', pressedOutside, true)
      window.removeEventListener('scroll', scrolledOutside, true)
      window.removeEventListener('resize', shut)
    }
  }, [open])

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      // Stops here, so Escape closes the menu and not a dialog the menu sits in.
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    const move = moveForKey(event.key, 'vertical')
    if (move) {
      event.preventDefault()
      const options = enabledOptions(event.currentTarget)
      const current = options.indexOf(document.activeElement as HTMLElement)
      options[stepIndex(current, options.length, move)]?.focus()
      return
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const key = event.key.toLowerCase()
      const hit = items.find((item) => !item.disabled && item.shortcut?.toLowerCase() === key)
      if (hit) {
        event.preventDefault()
        select(hit)
      }
    }
  }

  const button = cloneElement(trigger, {
    id: triggerId,
    'aria-haspopup': 'menu',
    'aria-expanded': open !== false,
    'aria-controls': open ? menuId : undefined,
    onClick: (event: MouseEvent<HTMLElement>) => {
      trigger.props.onClick?.(event)
      if (!event.defaultPrevented) setOpen(open ? false : 'first')
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      trigger.props.onKeyDown?.(event)
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setOpen(event.key === 'ArrowUp' ? 'last' : 'first')
      }
    },
  })

  return (
    <span ref={wrapRef} className={cn('k-menu-wrap', className)}>
      {button}
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          tabIndex={-1}
          className="k-menu"
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) => (
            <Fragment key={index}>
              {item.separator && index > 0 && <div className="k-menu-sep" role="separator" />}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                aria-keyshortcuts={item.shortcut}
                className={cn('k-opt', item.danger && 'k-opt--danger')}
                onClick={() => select(item)}
              >
                {item.icon && <Icon name={item.icon} />}
                {item.label}
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </span>
  )
}
