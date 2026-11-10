import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useRef, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { BackIcon, FlowBar, Icon, Problem, useAction } from '../lib/ui'

export const Route = createFileRoute('/_app/new')({
  validateSearch: (search): { idea?: string } => (typeof search.idea === 'string' ? { idea: search.idea } : {}),
  component: NewApp,
})

const MAX_FILE_BYTES = 10 * 1024 * 1024
const starters = ['Bookings', 'Quotes and invoices', 'Stock tracker', 'Job cards']

function NewApp() {
  const router = useRouter()
  const { idea } = Route.useSearch()
  const [text, setText] = useState(idea ?? '')
  const [file, setFile] = useState<File | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const action = useAction()

  const create = () => api<{ id: string }>('/apps', { method: 'POST' })

  // Start the chat brief with what the owner typed, and the file if they attached one.
  const start = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return action.setError('Describe your app in a sentence first.')
    let appId = ''
    const ok = await action.run(async () => {
      appId = (await create()).id
      const attachment = file
        ? await api(`/apps/${appId}/brief/attachments?name=${encodeURIComponent(file.name)}`, { file })
        : undefined
      await api(`/apps/${appId}/brief/messages`, { body: { text, attachment } })
    })
    if (ok) await router.navigate({ to: '/apps/$appId/brief/chat', params: { appId } })
  }

  const guided = async () => {
    let appId = ''
    const ok = await action.run(async () => {
      appId = (await create()).id
    })
    if (ok) await router.navigate({ to: '/apps/$appId/brief/guided', params: { appId } })
  }

  const attach = (chosen: File | undefined) => {
    if (!chosen) return
    if (chosen.size > MAX_FILE_BYTES) return action.setError('That file is over 10 MB. Attach a smaller one.')
    action.setError(null)
    setFile(chosen)
  }

  return (
    <div className="page">
      <FlowBar
        title="New app"
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <main className="center">
        <div className="start">
          <h1>What do you want to build?</h1>
          <p className="mut" style={{ marginTop: 10, fontSize: 15 }}>
            Describe it in a sentence. We’ll ask the rest.
          </p>

          <form className="idea" onSubmit={start}>
            <label htmlFor="idea" className="sr">
              Describe your app
            </label>
            <textarea
              id="idea"
              rows={3}
              maxLength={2000}
              autoFocus
              placeholder="A booking app for my hair salon where clients pay a deposit"
              value={text}
              onChange={(e) => setText(e.target.value)}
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
                onChange={(e) => attach(e.target.files?.[0])}
              />
              <button type="button" className="icon-b" aria-label="Attach a file" onClick={() => picker.current?.click()}>
                <Icon name="clip" size={17} />
              </button>
              <span className="file-tag">
                {file && (
                  <>
                    {file.name}{' '}
                    <button type="button" className="link small" onClick={() => setFile(null)}>
                      Remove
                    </button>
                  </>
                )}
              </span>
              <button className="icon-b solid" aria-label="Start" disabled={action.busy}>
                <Icon name="up" stroke={2} />
              </button>
            </div>
          </form>

          <div className="chips" style={{ marginTop: 16, gap: 8 }}>
            {starters.map((chip) => (
              <button key={chip} className="chip" onClick={() => setText(chip)}>
                {chip}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 16 }}>
            <Problem>{action.error}</Problem>
          </div>

          <p className="mut" style={{ marginTop: 48 }}>
            Not sure what you need?{' '}
            <button className="link" onClick={guided} disabled={action.busy}>
              Let us ask you a few questions →
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}
