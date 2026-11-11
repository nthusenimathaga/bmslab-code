import { useEffect, useId, useRef, type ReactNode } from 'react'

/** A popup over the page. The browser keeps focus inside it and closes it on Escape. */
export function Popup(props: { title: string; slim?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog className={`pop${props.slim ? ' slim' : ''}`} ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} onClose={props.onClose}>
      <h2 id={id}>{props.title}</h2>
      {props.children}
    </dialog>
  )
}
