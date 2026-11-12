import type { Attachment, RunMode, Selection } from '@bms/shared/workspace'
import { useRef, useState } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { picked } from '../chat'
import { useVoiceTyping } from '../useVoiceTyping'

const MAX_FILE_BYTES = 10 * 1024 * 1024

export type Draft = { text: string; mode: RunMode; attachment?: Attachment }

/**
 * Where the owner writes to the builder. `blocked` holds sending back while a run is under way;
 * `answering` means the next message answers the builder's question instead of starting a run.
 */
export function Composer(props: {
  appId: string
  startIn: RunMode
  blocked: boolean
  answering: boolean
  canSelect: boolean
  selecting: boolean
  selection: Selection | null
  onSelecting: (on: boolean) => void
  onDropSelection: () => void
  /** Resolves to true when the message was taken, so the box can be cleared. */
  onSend: (draft: Draft) => Promise<boolean>
}) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<RunMode>(props.startIn)
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [sending, setSending] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const upload = useAction()
  const voice = useVoiceTyping((heard) => setText((now) => (now.trim() ? `${now.trimEnd()} ${heard}` : heard)))

  const send = async () => {
    const said = text.trim()
    if (!said || sending || upload.busy || props.blocked) return
    setSending(true)
    const ok = await props.onSend({ text: said, mode, ...(attachment && { attachment }) })
    setSending(false)
    if (!ok) return
    setText('')
    setAttachment(null)
  }

  const attach = (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_FILE_BYTES) return upload.setError('File over 10 MB—pick a smaller one.')
    void upload.run(async () =>
      setAttachment(await api<Attachment>(`/apps/${props.appId}/attachments?name=${encodeURIComponent(file.name)}`, { file })),
    )
  }

  return (
    <div className="write">
      <Problem>{upload.error}</Problem>
      <Problem>{voice.error}</Problem>
      <div className={`box${voice.listening ? ' recording' : ''}`}>
        {(attachment || props.selection) && (
          <div className="picks">
            {props.selection && (
              <span className="pick">
                <span>{picked(props.selection)}</span>
                <button aria-label="Clear selection" onClick={props.onDropSelection}>
                  <Icon name="close" size={12} stroke={2} />
                </button>
              </span>
            )}
            {attachment && (
              <span className="pick">
                <span>{attachment.name}</span>
                <button aria-label={`Remove ${attachment.name}`} onClick={() => setAttachment(null)}>
                  <Icon name="close" size={12} stroke={2} />
                </button>
              </span>
            )}
          </div>
        )}
        <label htmlFor="ask" className="sr">
          Message
        </label>
        {voice.listening && (
          <div className="voice" role="status" aria-live="polite">
            <span className="wave" aria-hidden="true">
              {voice.levels.map((level, i) => (
                <span key={i} style={{ transform: `scaleY(${Math.max(0.12, level)})` }} />
              ))}
            </span>
            <span className="heard">{voice.partial || 'Listening…'}</span>
          </div>
        )}
        <textarea
          hidden={voice.listening}
          id="ask"
          rows={2}
          maxLength={4000}
          placeholder={props.answering ? 'Type your answer…' : mode === 'build' ? 'Describe a change…' : 'Ask a question…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void send()
            }
          }}
        />
        <div className="tools">
          <input
            ref={picker}
            type="file"
            className="sr"
            tabIndex={-1}
            aria-hidden="true"
            accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
            onChange={(e) => {
              attach(e.target.files?.[0])
              // Cleared so choosing the same file again after removing it still counts as a change.
              e.target.value = ''
            }}
          />
          <button className="tool" aria-label="Attach file" title="Attach file" disabled={upload.busy} onClick={() => picker.current?.click()}>
            <Icon name="clip" size={16} />
          </button>
          <button
            className="tool"
            aria-label="Tap part of the app to select it"
            title="Point at app"
            aria-pressed={props.selecting}
            disabled={!props.canSelect}
            onClick={() => props.onSelecting(!props.selecting)}
          >
            <Icon name="pointer" size={16} />
          </button>
          <div className="seg" role="radiogroup" aria-label="Mode">
            <button role="radio" aria-checked={mode === 'build'} title="Make changes now" onClick={() => setMode('build')}>
              Build
            </button>
            <button role="radio" aria-checked={mode === 'plan'} title="Ask questions only (nothing changes)" onClick={() => setMode('plan')}>
              Plan
            </button>
          </div>
          {voice.supported && (
            <button
              className={`tool${voice.listening ? ' stop' : ''}`}
              aria-label={voice.listening ? 'Stop' : 'Tap to speak'}
              title={voice.listening ? 'Stop' : 'Voice typing'}
              aria-pressed={voice.listening}
              disabled={voice.starting}
              onClick={voice.toggle}
            >
              <Icon name={voice.listening ? 'stop' : 'mic'} size={voice.listening ? 12 : 16} stroke={voice.listening ? 3 : 1.75} />
            </button>
          )}
          <button className="send" aria-label="Send" disabled={props.blocked || sending || upload.busy || voice.listening || !text.trim()} onClick={send}>
            <Icon name="up" size={16} stroke={2.25} />
          </button>
        </div>
      </div>
    </div>
  )
}
