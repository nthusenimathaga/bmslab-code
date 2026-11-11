import type { Check } from '@bms/shared/publish'

const marks = {
  pass: { fill: '#12A06A', path: 'm7.5 12 3 3 6-6' },
  warn: { fill: '#E06A00', path: 'M12 7v6M12 16.5v.5' },
  block: { fill: '#D93A2B', path: 'M8.5 8.5l7 7M15.5 8.5l-7 7' },
}

/** The round mark before a line of a checklist: passed, worth knowing, or in the way. */
export function CheckMark({ state, size = 16 }: { state: Check['state']; size?: number }) {
  const mark = marks[state]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={state === 'pass' ? 'Passed' : state === 'warn' ? 'Worth knowing' : 'Stops the publish'} style={{ flex: 'none' }}>
      <circle cx="12" cy="12" r="10" fill={mark.fill} />
      <path d={mark.path} fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
