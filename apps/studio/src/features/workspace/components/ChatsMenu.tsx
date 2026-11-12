import type { ChatSummary } from '@bms/shared/workspace'
import { useState } from 'react'
import { Icon } from '../../../components/Icon'
import { ago } from '../../../lib/format'
import { useDismiss } from '../../../lib/hooks'

/** The app's chats, and a way to start another. */
export function ChatsMenu(props: { chats: ChatSummary[]; current: string | null; canEdit: boolean; onPick: (id: string) => void; onNew: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const choose = (pick: () => void) => {
    setOpen(false)
    pick()
  }
  return (
    <div className="chats" ref={ref}>
      <button className="icon-b" aria-haspopup="menu" aria-expanded={open} aria-label="Past chats" title="Past chats" onClick={() => setOpen(!open)}>
        <Icon name="chats" />
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Past chats">
          {props.canEdit && (
            <>
              <button className="new" role="menuitem" onClick={() => choose(props.onNew)}>
                <Icon name="plus" size={14} stroke={2} />
                New chat
              </button>
              {props.chats.length > 0 && <hr />}
            </>
          )}
          {props.chats.map((c) => (
            <button key={c.id} role="menuitemradio" aria-checked={c.id === props.current} onClick={() => choose(() => props.onPick(c.id))}>
              <b>{c.title}</b>
              <small>{ago(c.updatedAt)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
