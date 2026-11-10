/*
 * The modals that are open right now, oldest first. Two things follow from it: the page behind does not
 * scroll while any modal is open, and toasts are drawn inside the top modal so it does not cover them.
 */
const stack: HTMLElement[] = []
const listeners = new Set<() => void>()
let unlockScroll: (() => void) | undefined

function lockScroll(): () => void {
  const root = document.documentElement
  const { overflow, paddingRight } = root.style
  // Hiding the scrollbar widens the page; the padding keeps the content from jumping sideways.
  const scrollbar = window.innerWidth - root.clientWidth
  root.style.overflow = 'hidden'
  if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`
  return () => {
    root.style.overflow = overflow
    root.style.paddingRight = paddingRight
  }
}

function changed() {
  for (const listener of listeners) listener()
}

/** Records a modal as open. Call the function it returns when the modal closes. */
export function registerModal(element: HTMLElement): () => void {
  stack.push(element)
  if (stack.length === 1) unlockScroll = lockScroll()
  changed()
  return () => {
    const at = stack.lastIndexOf(element)
    if (at === -1) return
    stack.splice(at, 1)
    if (stack.length === 0) unlockScroll?.()
    changed()
  }
}

export function subscribeToModals(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The modal on top, or null when none is open. */
export function topModal(): HTMLElement | null {
  return stack.at(-1) ?? null
}
