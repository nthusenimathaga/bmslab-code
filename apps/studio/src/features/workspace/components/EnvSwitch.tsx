import type { Env } from '@bms/shared/dashboard'
import { Icon } from '../../../components/Icon'

/** Test or Live. Everything on the screen follows it. */
export function EnvSwitch({ env, onPick }: { env: Env; onPick: (env: Env) => void }) {
  return (
    <div className="envs" role="group" aria-label="Viewing">
      <button aria-pressed={env === 'test'} onClick={() => onPick('test')}>
        Test
      </button>
      <button className="live" aria-pressed={env === 'live'} onClick={() => onPick('live')}>
        Online
      </button>
    </div>
  )
}

/** The strip across the top while the owner is looking at Live. */
export function LiveStrip({ onTest }: { onTest: () => void }) {
  return (
    <div className="live-strip" role="status">
      <span>
        <Icon name="lock" size={12} stroke={2.4} />
        Viewing Online — real users and data. Switch to Test to make changes.
      </span>
      <button onClick={onTest}>Back to Test</button>
    </div>
  )
}

/** What stands where the owner would write to the builder, while they are looking at Live. */
export function LiveNotice({ onTest }: { onTest: () => void }) {
  return (
    <div className="live-off">
      <span className="ico-tile">
        <Icon name="lock" />
      </span>
      <span>
        <b>Online is view only</b>
        <small>Switch to Test to make changes.</small>
      </span>
      <button className="b bp" onClick={onTest}>
        Switch to Test
      </button>
    </div>
  )
}
