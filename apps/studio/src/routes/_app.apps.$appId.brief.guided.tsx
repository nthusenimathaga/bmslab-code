import { checklist, missing } from '@bms/shared/brief'
import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { api, type AppDetail } from '../lib/api'
import { OptionCards, Typing, useBriefChat } from '../lib/brief-chat'
import { BackIcon, FlowBar, Problem } from '../lib/ui'

// The same briefing conversation as the chat, shown one question at a time.
export const Route = createFileRoute('/_app/apps/$appId/brief/guided')({
  loader: async ({ params }) => {
    const app = await api<AppDetail>(`/apps/${params.appId}`)
    if (app.brief.locked) throw redirect({ to: '/apps/$appId/plan', params })
    return app
  },
  component: GuidedBrief,
})

const OPENING = 'What business do you run?'

function GuidedBrief() {
  const { appId } = Route.useParams()
  const loaded = Route.useLoaderData()
  const chat = useBriefChat(appId, loaded.brief, { guided: true })
  const [picked, setPicked] = useState<string[]>([])
  const [typed, setTyped] = useState('')

  const asked = chat.messages.findLast((m) => m.role === 'assistant')
  const asking = !chat.busy && chat.messages.at(-1)?.role !== 'user'
  // What the agent said before its question is shown above it, smaller.
  const parts = (asked?.text ?? OPENING).split(/\n{2,}/)
  const question = parts.at(-1)!
  const lead = parts.slice(0, -1)

  const items = checklist(chat.brief)
  const answered = items.filter((entry) => entry.value !== null).length
  const ready = missing(chat.brief).length === 0
  const answer = typed.trim() || picked.join(', ')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!answer) return
    if (await chat.send(answer)) {
      setPicked([])
      setTyped('')
    }
  }

  return (
    <div className="page">
      <FlowBar
        title={chat.brief.appName ?? 'New app'}
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <main className="wizard">
        <form onSubmit={submit}>
          <div className="progress">
            <span>Question {chat.messages.filter((m) => m.role === 'assistant').length + (asking ? 1 : 0) || 1}</span>
            <span className="track" role="progressbar" aria-label="Brief" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={answered}>
              <span style={{ width: `${(answered / items.length) * 100}%` }} />
            </span>
          </div>

          {asking ? (
            <>
              {lead.map((line, i) => (
                <p key={i} className="mut lead">
                  {line}
                </p>
              ))}
              <h1>{question}</h1>
              {asked?.hint ? (
                <p className="mut" style={{ marginTop: 6 }}>
                  {asked.hint}
                </p>
              ) : (
                !asked && (
                  <p className="mut" style={{ marginTop: 6 }}>
                    or what innovative idea do you have in mind?
                  </p>
                )
              )}

              {asked?.options && (
                <div style={{ marginTop: 24 }}>
                  <OptionCards
                    options={asked.options}
                    multi={asked.multi ?? false}
                    picked={typed.trim() ? [] : picked}
                    onPick={(next) => {
                      setPicked(next)
                      setTyped('')
                    }}
                  />
                  {asked.multi && (
                    <p className="sub" style={{ marginTop: 8 }}>
                      Choose any that apply.
                    </p>
                  )}
                </div>
              )}

              <label htmlFor="own" className="sr">
                Your answer
              </label>
              <textarea
                id="own"
                className="in own"
                rows={asked?.options ? 1 : 3}
                maxLength={2000}
                autoFocus={!asked?.options}
                placeholder={asked?.options ? 'Or type your own answer…' : 'Type your answer…'}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </>
          ) : (
            <div style={{ marginTop: 32 }}>
              <Typing />
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Problem>{chat.error}</Problem>
          </div>
          <div className="row between" style={{ marginTop: 32 }}>
            <Link to="/apps/$appId/brief/chat" params={{ appId }} className="mut" style={{ textDecoration: 'none' }}>
              See the whole conversation
            </Link>
            <span className="row">
              {ready && (
                <Link className="b" to="/apps/$appId/brief" params={{ appId }}>
                  Review brief
                </Link>
              )}
              <button className="b bp" style={{ padding: '0 16px' }} disabled={chat.busy || !answer}>
                Continue
              </button>
            </span>
          </div>
        </form>
      </main>
    </div>
  )
}
