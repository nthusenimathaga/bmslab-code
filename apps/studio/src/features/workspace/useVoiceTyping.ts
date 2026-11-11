import { useEffect, useRef, useState } from 'react'

const VOICE_NOTICE = 'bms.voice-notice'

/** The part of the browser's speech-to-text this page uses. TypeScript knows its events but not the listener itself. */
type Listener = {
  lang: string
  onresult: ((e: SpeechRecognitionEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

/** The browser's speech-to-text, where it has one. Chrome and Safari still use the prefixed name. */
const speech = () => {
  const browser = window as { SpeechRecognition?: new () => Listener; webkitSpeechRecognition?: new () => Listener }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}

/**
 * Voice typing: the browser listens, and what it hears is handed to `onHeard`. The first time
 * on a browser, `notice` is up until the owner agrees to where their voice goes.
 */
export function useVoiceTyping(onHeard: (heard: string) => void) {
  const [notice, setNotice] = useState(false)
  const [listening, setListening] = useState(false)
  const ear = useRef<Listener | null>(null)

  // Stop listening when the owner leaves the page.
  useEffect(() => () => ear.current?.abort(), [])

  const listen = () => {
    const Speech = speech()
    if (!Speech) return
    const hearing = new Speech()
    hearing.lang = 'en-ZA'
    hearing.onresult = (e) => {
      const heard = Array.from(e.results)
        .slice(e.resultIndex)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim()
      if (heard) onHeard(heard)
    }
    hearing.onend = () => setListening(false)
    ear.current = hearing
    setListening(true)
    hearing.start()
  }
  const toggle = () => {
    if (listening) return ear.current?.stop()
    // The owner is told once, on this browser, where their voice goes.
    if (localStorage.getItem(VOICE_NOTICE)) return listen()
    setNotice(true)
  }
  const agree = () => {
    localStorage.setItem(VOICE_NOTICE, '1')
    setNotice(false)
    listen()
  }

  return { supported: speech() !== undefined, notice, listening, toggle, agree }
}
