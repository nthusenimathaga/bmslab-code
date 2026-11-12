import type { ChatMessage } from '@bms/shared/workspace'
import { Markdown } from '../../../components/Markdown'
import { picked, type ChatActions } from '../chat'
import { FailedCard } from './FailedCard'
import { OverrunCard } from './OverrunCard'
import { Question } from './Question'
import { VersionCard } from './VersionCard'

const worked = (ms: number) => (ms < 60_000 ? 'Worked for under 1 min' : `Worked for ${Math.floor(ms / 60_000)} min`)

/** One entry in the chat. */
export function Message({ m, on }: { m: ChatMessage; on: ChatActions }) {
  if (m.role === 'user') {
    return (
      <p className="me" data-kind="text" data-role="user">
        {m.text}
        {m.selection && <small>{picked(m.selection)}</small>}
        {m.attachment && <small>Attached: {m.attachment.name}</small>}
      </p>
    )
  }
  switch (m.kind) {
    case 'text':
      return (
        <div className="bot" data-kind="text" data-role="assistant">
          {m.workedMs !== undefined && <p className="sub">{worked(m.workedMs)}</p>}
          <Markdown text={m.text} />
          {m.readOnly && <p className="sub">Answered from your Test data · nothing changed</p>}
        </div>
      )
    case 'version':
      return <VersionCard m={m} on={on} />
    case 'question':
      return <Question m={m} on={on} />
    case 'failed':
      return <FailedCard m={m} on={on} />
    case 'overrun':
      return <OverrunCard m={m} on={on} />
  }
}
