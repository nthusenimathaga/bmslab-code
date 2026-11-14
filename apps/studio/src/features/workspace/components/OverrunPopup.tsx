import { useState } from 'react'
import { OptionCards } from '../../../components/OptionCards'
import { Problem } from '../../../components/Problem'
import type { BudgetChoice, ChatActions, Of } from '../chat'
import { Popup } from './Popup'

/**
 * A step paused: it is bigger than planned, and the owner chooses whether to finish it in full, do
 * less, or stop; or it reached a building limit, and the owner carries on once there is room.
 */
export function OverrunPopup({ m, on, onClose }: { m: Of<'overrun'>; on: ChatActions; onClose: () => void }) {
  const options: { choice: BudgetChoice; label: string; description: string }[] = m.limit
    ? [
        { choice: 'approve', label: 'Carry on', description: 'Picks up where it paused, once your build usage resets.' },
        { choice: 'stop', label: 'Stop', description: 'Drops this step. Your last version stays.' },
      ]
    : [
        { choice: 'approve', label: 'Finish in full', description: 'It uses more of your build usage than planned.' },
        { choice: 'simple', label: 'Keep it simple', description: 'Finish now with what was planned.' },
        { choice: 'stop', label: 'Stop', description: 'Drops this step. Your last version stays.' },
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
      <div style={{ marginTop: 16 }}>
        <OptionCards
          options={options}
          multi={false}
          picked={[options.find((o) => o.choice === choice)?.label ?? '']}
          disabled={on.busy}
          onPick={([label]) => setChoice(options.find((o) => o.label === label)?.choice ?? 'approve')}
        />
      </div>
      {on.error && (
        <div style={{ marginTop: 12 }}>
          <Problem>{on.error}</Problem>
        </div>
      )}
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
