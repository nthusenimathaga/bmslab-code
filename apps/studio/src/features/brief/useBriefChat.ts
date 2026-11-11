import type { Brief, BriefMessage } from '@bms/shared/brief'
import { useState } from 'react'
import { api, type AppDetail } from '../../lib/api'
import { useAction } from '../../lib/hooks'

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

export type BriefChat = ReturnType<typeof useBriefChat>
