import type { BriefMessage } from '@bms/shared/brief'
import { Markdown } from '../../../components/Markdown'
import { Answers } from './Answers'
import { Typing } from './Typing'

/** The briefing conversation so far. The newest question's answers can be picked while the brief can still change. */
export function BriefThread({
  messages,
  busy,
  canEdit,
  onAnswer,
}: {
  messages: BriefMessage[]
  busy: boolean
  canEdit: boolean
  onAnswer: (answer: string) => void
}) {
  const last = messages.at(-1)
  return (
    <>
      {messages.map((m, i) =>
        m.role === 'user' ? (
          <p key={i} className="said">
            {m.text}
            {m.attachment && <small>Attached: {m.attachment.name}</small>}
          </p>
        ) : (
          <div key={i} className="asked">
            <img src="/icon.png" alt="BMS Lab" />
            <div className="grow" style={{ minWidth: 0 }}>
              <Markdown text={m.text} />
              {m.hint && <p className="hint">{m.hint}</p>}
              {m.options && m === last && canEdit && (
                <Answers key={i} options={m.options} multi={m.multi ?? false} busy={busy} onAnswer={onAnswer} />
              )}
            </div>
          </div>
        ),
      )}
      {busy && (
        <div className="asked">
          <img src="/icon.png" alt="" />
          <Typing />
        </div>
      )}
    </>
  )
}
