import { useRef, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'

/** The box where the owner describes the app in a sentence, with a file if one helps. */
export function IdeaBox(props: {
  text: string
  file: File | null
  busy: boolean
  onText: (text: string) => void
  onAttach: (chosen: File | undefined) => void
  onRemoveFile: () => void
  onSubmit: (e: FormEvent) => void
}) {
  const picker = useRef<HTMLInputElement>(null)

  return (
    <form className="idea" onSubmit={props.onSubmit}>
      <label htmlFor="idea" className="sr">
        Describe your app
      </label>
      <textarea
        id="idea"
        rows={3}
        maxLength={2000}
        autoFocus
        placeholder="A collection pickup app for my logistics company where clients book and track drivers"
        value={props.text}
        onChange={(e) => props.onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) e.currentTarget.form?.requestSubmit()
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
          onChange={(e) => props.onAttach(e.target.files?.[0])}
        />
        <button type="button" className="icon-b" aria-label="Attach a file" onClick={() => picker.current?.click()}>
          <Icon name="clip" size={17} />
        </button>
        <span className="file-tag">
          {props.file && (
            <>
              {props.file.name}{' '}
              <button type="button" className="link small" onClick={props.onRemoveFile}>
                Remove
              </button>
            </>
          )}
        </span>
        <button className="icon-b solid" aria-label="Start" disabled={props.busy}>
          <Icon name="up" stroke={2} />
        </button>
      </div>
    </form>
  )
}
