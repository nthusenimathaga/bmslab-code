import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'

/** A popup over the page, with a close button in its corner. The browser keeps focus inside it and closes it on Escape. */
export function Popup(props: { title: string; lead?: ReactNode; slim?: boolean; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog className={`pop${props.slim ? ' slim' : ''}${props.wide ? ' wide' : ''}`} ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} onClose={props.onClose}>
      <div className="pop-head">
        <div>
          <h2 id={id}>{props.title}</h2>
          {props.lead && <p className="pop-lead">{props.lead}</p>}
        </div>
        <button type="button" className="icon-b pop-x" aria-label="Close" onClick={() => ref.current?.close()}>
          <Icon name="close" size={18} />
        </button>
      </div>
      {props.children}
    </dialog>
  )
}
