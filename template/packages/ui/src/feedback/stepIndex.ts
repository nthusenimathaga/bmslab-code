export type Move = 'next' | 'previous' | 'first' | 'last'

/** The move a key asks for, in a row (`horizontal`), a list (`vertical`) or a group that takes all four arrows. */
export function moveForKey(key: string, axis: 'horizontal' | 'vertical' | 'both'): Move | undefined {
  if (key === 'Home') return 'first'
  if (key === 'End') return 'last'
  if (axis !== 'vertical' && key === 'ArrowRight') return 'next'
  if (axis !== 'vertical' && key === 'ArrowLeft') return 'previous'
  if (axis !== 'horizontal' && key === 'ArrowDown') return 'next'
  if (axis !== 'horizontal' && key === 'ArrowUp') return 'previous'
  return undefined
}

/**
 * Where focus lands after a move through `count` items. Next and previous wrap round at the ends.
 * `current` is -1 when nothing in the list has focus yet.
 */
export function stepIndex(current: number, count: number, move: Move): number {
  if (count <= 0) return -1
  if (move === 'first') return 0
  if (move === 'last') return count - 1
  if (move === 'next') return current < 0 ? 0 : (current + 1) % count
  return current <= 0 ? count - 1 : current - 1
}
