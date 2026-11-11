import { useState } from 'react'
import { OptionCards } from '../../../components/OptionCards'
import type { ChatActions, Of } from '../chat'

/**
 * Something the builder asked. One question with one answer is answered by clicking it;
 * anything more is ticked first and then sent.
 */
export function Question({ m, on }: { m: Of<'question'>; on: ChatActions }) {
  const [chosen, setChosen] = useState<Record<string, string[]>>({})
  const oneClick = m.asked.length === 1 && !m.asked[0]?.multiSelect
  const send = (all: Record<string, string[]>) =>
    on.answer(m.questionId, Object.fromEntries(m.asked.map((q) => [q.question, (all[q.question] ?? []).join(', ')])))

  return (
    <div className="ask" data-kind="question" data-role="assistant">
      {m.asked.map((q) => (
        <div key={q.question}>
          <b>{q.question}</b>
          {m.answers ? (
            <p className="mut">{m.answers[q.question]}</p>
          ) : (
            <OptionCards
              options={q.options}
              multi={q.multiSelect ?? false}
              picked={chosen[q.question] ?? []}
              disabled={on.busy || !on.canEdit}
              onPick={(labels) => {
                const next = { ...chosen, [q.question]: labels }
                setChosen(next)
                if (oneClick) void send(next)
              }}
            />
          )}
        </div>
      ))}
      {!m.answers && !oneClick && on.canEdit && (
        <div className="row end">
          <button className="b bp b-sm" disabled={on.busy || !m.asked.every((q) => chosen[q.question]?.length)} onClick={() => send(chosen)}>
            Send answer
          </button>
        </div>
      )}
    </div>
  )
}
