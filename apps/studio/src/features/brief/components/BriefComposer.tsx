import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'

/** Where the owner types an answer in the briefing chat. `onSend` resolves to true when the agent has replied. */
export function BriefComposer({ placeholder, busy, onSend }: { placeholder: string; busy: boolean; onSend: (answer: string) => Promise<boolean> }) {
  const [text, setText] = useState('')

  const sendTyped = async () => {
    const said = text
    setText('')
    if (!(await onSend(said))) setText(said)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void sendTyped()
  }

  return (
    <form className="composer" onSubmit={submit}>
      <label htmlFor="msg" className="sr">
        Your answer
      </label>
      <textarea
        id="msg"
        rows={1}
        maxLength={2000}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void sendTyped()
          }
        }}
      />
      <button className="icon-b solid" aria-label="Send" disabled={busy || !text.trim()}>
        <Icon name="up" stroke={2} />
      </button>
    </form>
  )
}
