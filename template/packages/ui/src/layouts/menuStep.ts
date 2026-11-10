/**
 * Where an arrow key moves the focus in a menu of `count` items. `current` is the focused item,
 * or -1 while the focus is still on the menu's button: from there Down goes to the first item
 * and Up to the last. Inside the menu the keys wrap around.
 */
export function menuStep(current: number, step: 1 | -1, count: number): number {
  if (count === 0) return -1
  if (current === -1) return step === 1 ? 0 : count - 1
  return (current + step + count) % count
}
