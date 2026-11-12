import { useEffect, useRef, useState } from 'react'
import { ApiError, api } from '../../lib/api'

const RATE = 16_000
/** AssemblyAI asks for audio in 50 ms pieces. */
const CHUNK = RATE / 20
const BARS = 28

/** Copies the microphone's samples out of the audio thread, so they can be sent. */
const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true }
}
registerProcessor('tap', Tap)`

type Session = { ws: WebSocket; context: AudioContext; stream: MediaStream; frame: number }

/**
 * Voice typing with AssemblyAI. The microphone streams straight to AssemblyAI with a one-use
 * token from the API; each finished sentence is handed to `onHeard`, and `partial` holds the
 * one still being spoken. `levels` are the bars of the waveform shown while recording.
 */
export function useVoiceTyping(onHeard: (heard: string) => void) {
  const [listening, setListening] = useState(false)
  const [starting, setStarting] = useState(false)
  const [partial, setPartial] = useState('')
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0))
  const [error, setError] = useState<string | null>(null)
  const session = useRef<Session | null>(null)
  const heard = useRef(onHeard)
  heard.current = onHeard
  const pending = useRef('')

  const finish = () => {
    const s = session.current
    if (!s) return
    session.current = null
    cancelAnimationFrame(s.frame)
    s.stream.getTracks().forEach((t) => t.stop())
    void s.context.close().catch(() => undefined)
    if (pending.current.trim()) heard.current(pending.current.trim())
    pending.current = ''
    setPartial('')
    setLevels(Array(BARS).fill(0))
    setListening(false)
  }

  // Stop recording when the owner leaves the page.
  useEffect(() => () => {
    session.current?.ws.close()
    finish()
  }, [])

  const start = async () => {
    setError(null)
    setStarting(true)
    try {
      const { token } = await api<{ token: string }>('/voice/token', { method: 'POST' })
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      const context = new AudioContext({ sampleRate: RATE })
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)

      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.6
      const tap = new AudioWorkletNode(context, 'tap')
      source.connect(analyser)
      source.connect(tap)

      const ws = new WebSocket(`wss://streaming.assemblyai.com/v3/ws?sample_rate=${RATE}&encoding=pcm_s16le&speech_model=universal-3-5-pro&token=${encodeURIComponent(token)}`)
      ws.binaryType = 'arraybuffer'
      ws.onmessage = (e) => {
        const message = JSON.parse(String(e.data)) as { type: string; transcript?: string; end_of_turn?: boolean }
        if (message.type !== 'Turn') return
        const text = message.transcript ?? ''
        if (message.end_of_turn) {
          pending.current = ''
          setPartial('')
          if (text.trim()) heard.current(text.trim())
        } else {
          pending.current = text
          setPartial(text)
        }
      }
      ws.onerror = () => setError('Voice typing stopped. Try again.')
      ws.onclose = finish

      // Gather the samples into 50 ms pieces of 16-bit audio.
      let buffer = new Float32Array(0)
      tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
        const joined = new Float32Array(buffer.length + e.data.length)
        joined.set(buffer)
        joined.set(e.data, buffer.length)
        buffer = joined
        while (buffer.length >= CHUNK) {
          const piece = buffer.subarray(0, CHUNK)
          const pcm = new Int16Array(CHUNK)
          for (let i = 0; i < CHUNK; i++) pcm[i] = Math.max(-1, Math.min(1, piece[i]!)) * 0x7fff
          if (ws.readyState === WebSocket.OPEN) ws.send(pcm.buffer)
          buffer = buffer.slice(CHUNK)
        }
      }

      // The waveform: how loud each band is, a few times a second.
      const bins = new Uint8Array(analyser.frequencyBinCount)
      let last = 0
      const draw = (now: number) => {
        if (!session.current) return
        session.current.frame = requestAnimationFrame(draw)
        if (now - last < 50) return
        last = now
        analyser.getByteFrequencyData(bins)
        setLevels(Array.from({ length: BARS }, (_, i) => (bins[Math.floor((i / BARS) * bins.length * 0.8)] ?? 0) / 255))
      }
      session.current = { ws, context, stream, frame: 0 }
      session.current.frame = requestAnimationFrame(draw)
      setListening(true)
    } catch (err) {
      finish()
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Allow microphone access in your browser to use voice typing.'
            : 'Voice typing could not start. Try again.',
      )
    } finally {
      setStarting(false)
    }
  }

  const stop = () => {
    const ws = session.current?.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return finish()
    // Finish the sentence being spoken, then end the session; the socket closes after AssemblyAI's last word.
    ws.send(JSON.stringify({ type: 'ForceEndpoint' }))
    ws.send(JSON.stringify({ type: 'Terminate' }))
    session.current?.stream.getTracks().forEach((t) => t.stop())
    setTimeout(() => ws.close(), 3000)
  }

  return {
    supported: typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof AudioWorkletNode !== 'undefined',
    listening,
    starting,
    partial,
    levels,
    error,
    toggle: () => (listening ? stop() : void start()),
  }
}
