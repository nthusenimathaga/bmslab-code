import type { BriefOption } from '@bms/shared/brief'
import { useState } from 'react'
import { OptionCards } from '../../../components/OptionCards'

/** In the chat, one choice answers at once; when several are allowed, the owner ticks them and sends. */
export function Answers(props: { options: BriefOption[]; multi: boolean; busy: boolean; onAnswer: (answer: string) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  return (
    <div className="choices">
      <OptionCards
        options={props.options}
        multi={props.multi}
        picked={picked}
        disabled={props.busy}
        onPick={(next) => (props.multi ? setPicked(next) : props.onAnswer(next[0]!))}
      />
      {props.multi && (
        <div className="row between">
          <span className="sub">Pick as many as you like.</span>
          <button className="b bp b-sm" disabled={props.busy || !picked.length} onClick={() => props.onAnswer(picked.join(', '))}>
            Send answer
          </button>
        </div>
      )}
    </div>
  )
}
