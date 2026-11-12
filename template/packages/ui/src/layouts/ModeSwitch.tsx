import { Icon } from '../foundations/Icon'
import { useColorMode } from '../foundations/KitProvider'

/** Switches the app between light and dark. The choice is remembered on this device. */
export function ModeSwitch() {
  const { mode, setMode } = useColorMode()
  const next = mode === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      className="k-btn k-btn--ghost k-btn--icon k-btn--sm"
      aria-label={`Switch to ${next} mode`}
      onClick={() => setMode(next)}
    >
      <Icon name={next === 'dark' ? 'moon' : 'sun'} />
    </button>
  )
}
