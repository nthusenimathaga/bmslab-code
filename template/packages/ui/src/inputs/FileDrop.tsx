import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Field, useFieldIds, type FieldTextProps } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'
import { Progress } from '../atoms/Progress'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { fileProblem, formatSize, parseSize } from './files'
import { useControlled } from './useTextValue'

export type FileDropProps = FieldTextProps & {
  /** What may be added, written as for a file input: "image/*,.pdf". */
  accept?: string
  /** The largest file allowed: a number of bytes, or text such as "10MB". */
  max?: number | string
  /** Lets people add more than one file. Without it a new file takes the place of the last. */
  multiple?: boolean
  /** The chosen files, when the parent holds them. */
  value?: File[]
  defaultValue?: File[]
  onChange?: (files: File[]) => void
  /** Upload progress by file name, from 0 to 100. A file listed here shows a bar and its percentage. */
  progress?: Record<string, number>
  /** The small line inside the drop area, such as "JPG, PNG or PDF up to 10 MB". Says the size limit unless set. */
  hint?: ReactNode
  /** With a name the chosen files are sent with the form, like a file input. */
  name?: string
  disabled?: boolean
  required?: boolean
  id?: string
  className?: string
}

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified

/**
 * An area to drop files on or click to choose them. Files of the wrong type or over the size
 * limit are turned away with a message; the rest are listed underneath.
 */
export function FileDrop({
  label,
  help,
  error,
  optional,
  hideLabel,
  accept,
  max,
  multiple = false,
  value,
  defaultValue = [],
  onChange,
  progress,
  hint,
  name,
  disabled,
  required,
  id,
  className,
}: FileDropProps) {
  const ids = useFieldIds(id)
  const [files, setFiles] = useControlled(value, defaultValue, onChange)
  const [rejection, setRejection] = useState<string>()
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const maxBytes = max === undefined ? null : parseSize(max)

  // Keep the real file input holding exactly the listed files, so a form posts dropped files too
  // and never posts a file that was turned away.
  function fillInput(list: File[]) {
    if (!input.current) return
    try {
      const transfer = new DataTransfer()
      for (const file of list) transfer.items.add(file)
      input.current.files = transfer.files
    } catch {
      // Browsers that cannot build a file list still post whatever the file chooser picked.
    }
  }
  useEffect(() => fillInput(files), [files])

  function add(incoming: File[]) {
    const problems = incoming.map((file) => fileProblem(file, accept, maxBytes))
    const good = incoming.filter((_, index) => problems[index] === null)
    const messages = problems.filter((problem) => problem !== null)
    setRejection(messages.length > 0 ? messages.join(' ') : undefined)
    if (good.length === 0) {
      fillInput(files)
      return
    }
    if (multiple) setFiles([...files, ...good.filter((file) => !files.some((held) => sameFile(held, file)))])
    else setFiles(good.slice(0, 1))
  }

  function onDrag(event: DragEvent<HTMLLabelElement>) {
    // Without this the browser opens the dropped file instead of handing it over.
    event.preventDefault()
    // Moving onto the icon or the text inside the area also fires a leave: that one does not count.
    const stillInside = event.type === 'dragleave' && event.currentTarget.contains(event.relatedTarget as Node | null)
    if (!disabled && !stillInside) setOver(event.type !== 'dragleave')
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setOver(false)
    if (!disabled) add(Array.from(event.dataTransfer.files))
  }

  const shownError = error || rejection
  const shownHint = hint ?? (maxBytes != null ? `Up to ${formatSize(maxBytes)}` : undefined)

  return (
    <Field
      label={label}
      help={help}
      error={shownError}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      <label
        htmlFor={ids.id}
        className={cn(
          'k-drop',
          over && 'k-drop--over',
          Boolean(shownError) && 'k-drop--error',
          disabled && 'k-drop--disabled',
        )}
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={onDrag}
        onDrop={onDrop}
      >
        <input
          ref={input}
          id={ids.id}
          type="file"
          className="k-sr"
          name={name}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          required={required}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(ids, { help, error: shownError })}
          onChange={(event) => add(Array.from(event.target.files ?? []))}
        />
        <Icon name="upload" size={20} className="k-drop-icon" />
        <span className="k-drop-title">
          Drop files or <span className="k-drop-browse">browse</span>
        </span>
        {shownHint != null && <span className="k-help">{shownHint}</span>}
      </label>
      {/* Read out when a file is turned away: the drop itself moves no focus. */}
      <span className="k-sr" role="status">
        {rejection}
      </span>
      {files.length > 0 && (
        <ul className="k-files">
          {files.map((file) => {
            const percent = progress?.[file.name]
            return (
              <li key={`${file.name}-${file.size}-${file.lastModified}`} className="k-file">
                <Icon name="file" className="k-file-icon" />
                <div className="k-file-body">
                  <span className="k-file-name">{file.name}</span>
                  {percent === undefined ? (
                    <span className="k-help">{formatSize(file.size)}</span>
                  ) : (
                    <Progress value={percent} aria-label={`Uploading ${file.name}`} />
                  )}
                </div>
                {percent === undefined ? (
                  <button
                    type="button"
                    className="k-file-remove"
                    aria-label={`Remove ${file.name}`}
                    disabled={disabled}
                    onClick={() => setFiles(files.filter((held) => held !== file))}
                  >
                    <Icon name="x" size={14} />
                  </button>
                ) : (
                  <span className="k-help">{Math.round(percent)}%</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Field>
  )
}
