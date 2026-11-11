import { checklist, missing } from '@bms/shared/brief'
import { Link } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../../../components/Problem'
import type { BriefChat } from '../useBriefChat'
import { GuidedQuestion } from './GuidedQuestion'
import { Typing } from './Typing'

/** The briefing conversation one question at a time: how far along it is, the question, and the way on. */
export function GuidedForm({ appId, chat }: { appId: string; chat: BriefChat }) {
  const [picked, setPicked] = useState<string[]>([])
  const [typed, setTyped] = useState('')

  const asked = chat.messages.findLast((m) => m.role === 'assistant')
  const asking = !chat.busy && chat.messages.at(-1)?.role !== 'user'

  const items = checklist(chat.brief)
  const answered = items.filter((entry) => entry.value !== null).length
  const ready = missing(chat.brief).length === 0
  const answer = typed.trim() || picked.join(', ')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!answer) return
    if (await chat.send(answer)) {
      setPicked([])
      setTyped('')
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="progress">
        <span>Question {chat.messages.filter((m) => m.role === 'assistant').length + (asking ? 1 : 0) || 1}</span>
        <span className="track" role="progressbar" aria-label="Brief" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={answered}>
          <span style={{ width: `${(answered / items.length) * 100}%` }} />
        </span>
      </div>

      {asking ? (
        <GuidedQuestion
          asked={asked}
          picked={picked}
          typed={typed}
          onPick={(next) => {
            setPicked(next)
            setTyped('')
          }}
          onType={setTyped}
        />
      ) : (
        <div style={{ marginTop: 32 }}>
          <Typing />
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <Problem>{chat.error}</Problem>
      </div>
      <div className="row between" style={{ marginTop: 32 }}>
        <Link to="/apps/$appId/brief/chat" params={{ appId }} className="mut" style={{ textDecoration: 'none' }}>
          See the whole conversation
        </Link>
        <span className="row">
          {ready && (
            <Link className="b" to="/apps/$appId/brief" params={{ appId }}>
              Review brief
            </Link>
          )}
          <button className="b bp" style={{ padding: '0 16px' }} disabled={chat.busy || !answer}>
            Continue
          </button>
        </span>
      </div>
    </form>
  )
}
