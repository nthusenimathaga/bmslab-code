import { useState } from 'react'
import { OptionCards } from '../../../components/OptionCards'
import { credits } from '../../../lib/format'
import type { BudgetChoice, ChatActions, Of } from '../chat'
import { Popup } from './Popup'

/** A step has used its credits: the owner chooses whether to spend more, do less, or stop. */
export function OverrunPopup({ m, on, onClose }: { m: Of<'overrun'>; on: ChatActions; onClose: () => void }) {
  const options: { choice: BudgetChoice; label: string; description: string }[] = [
    { choice: 'approve', label: `Approve ${credits(m.needs)} more credits`, description: 'Finish the step as planned.' },
    { choice: 'simple', label: 'Keep it simple', description: `Leave out the extra and finish within the original ${credits(m.planned)}.` },
    { choice: 'stop', label: 'Stop here', description: 'Leave the step paused. You can decide later in chat.' },
  ]
  const [choice, setChoice] = useState<BudgetChoice>('approve')
  const go = async () => {
    if (await on.budget(m.runId, choice)) onClose()
  }
  return (
    <Popup title={m.title} slim onClose={onClose}>
      <p className="mut" style={{ marginTop: 6, lineHeight: 1.55 }}>
        {m.text}
      </p>
      <dl className="facts">
        <div>
          <dt>Planned for this step</dt>
          <dd>{credits(m.planned)}</dd>
        </div>
        <div>
          <dt>Used so far</dt>
          <dd>{credits(m.used)}</dd>
        </div>
        <div className="sum">
          <dt>Needs about</dt>
          <dd>{credits(m.needs)} more</dd>
        </div>
      </dl>
      <div style={{ marginTop: 16 }}>
        <OptionCards
          options={options}
          multi={false}
          picked={[options.find((o) => o.choice === choice)?.label ?? '']}
          disabled={on.busy}
          onPick={([label]) => setChoice(options.find((o) => o.label === label)?.choice ?? 'approve')}
        />
      </div>
      <p className="sub" style={{ marginTop: 14 }}>
        Balance {credits(on.balance)} credits
      </p>
      <div className="row end" style={{ marginTop: 20 }}>
        <button className="b" onClick={onClose}>
          Not now
        </button>
        <button className="b bp" disabled={on.busy} onClick={go}>
          Continue
        </button>
      </div>
    </Popup>
  )
}
