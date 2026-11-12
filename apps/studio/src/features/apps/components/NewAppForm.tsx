import { useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { IdeaBox } from './IdeaBox'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const starters = ['Collection & delivery tracker', 'Quotes & invoices', 'Stock tracker', 'Job cards (track work, drivers & parts)']

/** How a new app starts: the owner describes it, or asks to be guided. `idea` is what the box starts with. */
export function NewAppForm({ idea }: { idea?: string }) {
  const router = useRouter()
  const [text, setText] = useState(idea ?? '')
  const [file, setFile] = useState<File | null>(null)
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
    <>
      <IdeaBox text={text} file={file} busy={action.busy} onText={setText} onAttach={attach} onRemoveFile={() => setFile(null)} onSubmit={start} />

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
          Let us guide you through the process →
        </button>
      </p>
    </>
  )
}
