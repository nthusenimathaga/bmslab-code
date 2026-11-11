import type { BriefMessage } from '@bms/shared/brief'
import { OptionCards } from '../../../components/OptionCards'

const OPENING = 'What business do you run?'

/** One question of the guide: the answers on offer, and a box for the owner's own. */
export function GuidedQuestion({
  asked,
  picked,
  typed,
  onPick,
  onType,
}: {
  asked: BriefMessage | undefined
  picked: string[]
  typed: string
  onPick: (picked: string[]) => void
  onType: (typed: string) => void
}) {
  // What the agent said before its question is shown above it, smaller.
  const parts = (asked?.text ?? OPENING).split(/\n{2,}/)
  const question = parts.at(-1)!
  const lead = parts.slice(0, -1)

  return (
    <>
      {lead.map((line, i) => (
        <p key={i} className="mut lead">
          {line}
        </p>
      ))}
      <h1>{question}</h1>
      {asked?.hint ? (
        <p className="mut" style={{ marginTop: 6 }}>
          {asked.hint}
        </p>
      ) : (
        !asked && (
          <p className="mut" style={{ marginTop: 6 }}>
            or what innovative idea do you have in mind?
          </p>
        )
      )}

      {asked?.options && (
        <div style={{ marginTop: 24 }}>
          <OptionCards options={asked.options} multi={asked.multi ?? false} picked={typed.trim() ? [] : picked} onPick={onPick} />
          {asked.multi && (
            <p className="sub" style={{ marginTop: 8 }}>
              Choose any that apply.
            </p>
          )}
        </div>
      )}

      <label htmlFor="own" className="sr">
        Your answer
      </label>
      <textarea
        id="own"
        className="in own"
        rows={asked?.options ? 1 : 3}
        maxLength={2000}
        autoFocus={!asked?.options}
        placeholder={asked?.options ? 'Or type your own answer…' : 'Type your answer…'}
        value={typed}
        onChange={(e) => onType(e.target.value)}
      />
    </>
  )
}
