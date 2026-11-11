import { PHONE_WIDTH } from '@bms/shared/studio'
import { useEffect, useState } from 'react'

/** True while the window is narrower than a phone's width. */
export function useIsPhone() {
  const query = `(max-width: ${PHONE_WIDTH - 1}px)`
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setPhone(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])
  return phone
}
