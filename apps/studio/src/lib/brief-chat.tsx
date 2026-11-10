import type { Brief, BriefMessage, BriefOption } from '@bms/shared/brief'
import { useState } from 'react'
import { api, type AppDetail } from './api'
import { Icon, useAction } from './ui'

/**
 * The briefing conversation, shared by its two faces: the chat, and the one-question-at-a-time
 * guide. Both send the owner's answer to the same agent and show what comes back.
 */
export function useBriefChat(appId: string, loaded: AppDetail['brief'], { guided = false } = {}) {
  const [brief, setBrief] = useState(loaded.data)
  const [messages, setMessages] = useState(loaded.messages)
  const action = useAction()

  /** Send an answer. Resolves to true when the agent has replied. */
  const send = async (answer: string, attachment?: BriefMessage['attachment']) => {
    const said = answer.trim()
    if (!said || action.busy) return false
    const before = messages
    setMessages([...before, { role: 'user', text: said, ...(attachment && { attachment }) }])
    const ok = await action.run(async () => {
      const next = await api<{ data: Brief; messages: BriefMessage[] }>(`/apps/${appId}/brief/messages`, {
        body: { text: said, attachment, ...(guided && { guided }) },
      })
      setBrief(next.data)
      setMessages(next.messages)
    })
    if (!ok) setMessages(before)
    return ok
  }

  return { brief, messages, send, busy: action.busy, error: action.error }
}

/**
 * The answers offered with a question, as cards: a name and what choosing it means.
 * `picked` holds the labels chosen so far; with `multi` several can be, otherwise one.
 */
export function OptionCards(props: {
  options: BriefOption[]
  multi: boolean
  picked: string[]
  disabled?: boolean
  onPick: (picked: string[]) => void
}) {
  const toggle = (label: string) =>
    props.onPick(props.multi ? (props.picked.includes(label) ? props.picked.filter((l) => l !== label) : [...props.picked, label]) : [label])

  return (
    <div className="cards" role={props.multi ? 'group' : 'radiogroup'} aria-label="Answers">
      {props.options.map((option) => (
        <button
          key={option.label}
          type="button"
          role={props.multi ? 'checkbox' : 'radio'}
          aria-checked={props.picked.includes(option.label)}
          disabled={props.disabled}
          onClick={() => toggle(option.label)}
        >
          <span className={`box${props.multi ? '' : ' round'}`}>
            <Icon name="check" size={11} stroke={3.5} />
          </span>
          <span>
            <b>{option.label}</b>
            {option.description && <small>{option.description}</small>}
          </span>
        </button>
      ))}
    </div>
  )
}

export const Typing = () => (
  <div className="typing" aria-label="BMS Lab is typing">
    <span />
    <span />
    <span />
  </div>
)
