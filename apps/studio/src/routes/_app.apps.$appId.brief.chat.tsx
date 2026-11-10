import { checklist, type BriefOption } from '@bms/shared/brief'
import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, type AppDetail } from '../lib/api'
import { OptionCards, Typing, useBriefChat } from '../lib/brief-chat'
import { BackIcon, FlowBar, Icon, Problem } from '../lib/ui'

export const Route = createFileRoute('/_app/apps/$appId/brief/chat')({
  loader: async ({ params }) => {
    const app = await api<AppDetail>(`/apps/${params.appId}`)
    if (app.brief.locked) throw redirect({ to: '/apps/$appId/plan', params })
    return app
  },
  component: BriefChat,
})

function BriefChat() {
  const { appId } = Route.useParams()
  const loaded = Route.useLoaderData()
  const chat = useBriefChat(appId, loaded.brief)
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [chat.messages.length, chat.busy])

  const sendTyped = async () => {
    const said = text
    setText('')
    if (!(await chat.send(said))) setText(said)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void sendTyped()
  }

  const items = checklist(chat.brief)
  const answered = items.filter((entry) => entry.value !== null).length
  const last = chat.messages.at(-1)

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
      <div className="chat">
        <section className="talk" aria-label="Conversation">
          {chat.messages.map((m, i) =>
            m.role === 'user' ? (
              <p key={i} className="said">
                {m.text}
                {m.attachment && <small>Attached: {m.attachment.name}</small>}
              </p>
            ) : (
              <div key={i} className="asked">
                <img src="/icon.png" alt="BMS Lab" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <p>{m.text}</p>
                  {m.hint && <p className="hint">{m.hint}</p>}
                  {m.options && m === last && loaded.canEdit && (
                    <Answers key={i} options={m.options} multi={m.multi ?? false} busy={chat.busy} onAnswer={chat.send} />
                  )}
                </div>
              </div>
            ),
          )}
          {chat.busy && (
            <div className="asked">
              <img src="/icon.png" alt="" />
              <Typing />
            </div>
          )}
          <Problem>{chat.error}</Problem>

          {loaded.canEdit && (
            <form className="composer" onSubmit={submit}>
              <label htmlFor="msg" className="sr">
                Your answer
              </label>
              <textarea
                id="msg"
                rows={1}
                maxLength={2000}
                placeholder={last?.options ? 'Or type your own answer…' : 'Type an answer…'}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void sendTyped()
                  }
                }}
              />
              <button className="icon-b solid" aria-label="Send" disabled={chat.busy || !text.trim()}>
                <Icon name="up" stroke={2} />
              </button>
            </form>
          )}
          <div ref={end} />
        </section>

        <aside className="side" aria-label="Brief so far">
          <div className="row between" style={{ alignItems: 'baseline' }}>
            <h2>Brief</h2>
            <span className="sub" data-testid="brief-progress">
              {answered} of {items.length}
            </span>
          </div>
          <dl>
            {items.map((entry) => (
              <div key={entry.key}>
                <dt>{entry.label}</dt>
                <dd className={entry.value === null ? 'unset' : undefined}>{entry.value ?? 'Not set'}</dd>
              </div>
            ))}
          </dl>
          <Link className="b" style={{ marginTop: 12, width: '100%' }} to="/apps/$appId/brief" params={{ appId }}>
            Review brief
          </Link>
        </aside>
      </div>
    </div>
  )
}

/** In the chat, one choice answers at once; when several are allowed, the owner ticks them and sends. */
function Answers(props: { options: BriefOption[]; multi: boolean; busy: boolean; onAnswer: (answer: string) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  return (
    <div className="choices">
      <OptionCards
        options={props.options}
        multi={props.multi}
        picked={picked}
        disabled={props.busy}
        onPick={(next) => (props.multi ? setPicked(next) : props.onAnswer(next[0]!))}
      />
      {props.multi && (
        <div className="row between">
          <span className="sub">Choose any that apply.</span>
          <button className="b bp b-sm" disabled={props.busy || !picked.length} onClick={() => props.onAnswer(picked.join(', '))}>
            Send answer
          </button>
        </div>
      )}
    </div>
  )
}
