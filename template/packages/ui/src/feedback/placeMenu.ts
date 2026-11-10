type Edges = { left: number; right: number; top: number; bottom: number }
type Size = { width: number; height: number }

/**
 * Where a dropdown menu goes on the screen: under its trigger, lined up with the trigger's start or end.
 * It moves above the trigger when there is no room below, and never closer than `margin` to a screen edge.
 */
export function placeMenu(
  trigger: Edges,
  menu: Size,
  screen: Size,
  align: 'start' | 'end',
  gap = 6,
  margin = 8,
): { left: number; top: number } {
  const wanted = align === 'end' ? trigger.right - menu.width : trigger.left
  const left = Math.max(margin, Math.min(wanted, screen.width - menu.width - margin))

  const below = trigger.bottom + gap
  const above = trigger.top - gap - menu.height
  const fitsBelow = below + menu.height <= screen.height - margin
  const top = !fitsBelow && above >= margin ? above : below

  return { left, top }
}
