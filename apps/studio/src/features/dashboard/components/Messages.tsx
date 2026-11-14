import type { MessageUsage } from '@bms/shared/account'
import type { Messages as MessagesData, MessageEntry } from '@bms/shared/dashboard'
import { Link } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { count, when } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Tabs, Waiting } from './parts'

const status: Record<MessageEntry['status'], { label: string; tone: 'green' | 'orange' | 'red' | 'grey' }> = {
  sent: { label: 'Sent', tone: 'green' },
  delivered: { label: 'Delivered', tone: 'green' },
  queued: { label: 'Sending…', tone: 'orange' },
  bounced: { label: 'Bad email address (Bounced)', tone: 'red' },
  complained: { label: 'Reported as spam', tone: 'red' },
  failed: { label: 'Failed', tone: 'red' },
  refused: { label: 'Not sent', tone: 'red' },
  dropped: { label: 'Blocked (not a test contact)', tone: 'grey' },
}

/** What the app has sent by SMS and email. In Test, only the team and the testers listed here receive anything. */
export function Messages({ appId, env, canChange }: SectionProps) {
  const path = `/apps/${appId}/dashboard`
  const { data, refusal, reload } = useLoad<MessagesData>(`${path}/messages?env=${env}`)
  const [channel, setChannel] = useState<'sms' | 'email'>('sms')
  const [contact, setContact] = useState('')
  const action = useAction()

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await action.run(async () => {
      await api(`${path}/testers`, { body: { contact } })
      await reload()
    })
    if (ok) setContact('')
  }
  const remove = (tester: string) =>
    action.run(async () => {
      await api(`${path}/testers?contact=${encodeURIComponent(tester)}`, { method: 'DELETE' })
      await reload()
    })

  if (!data) {
    return (
      <>
        <Head title="Messages" env={env} />
        <Waiting refusal={refusal} />
      </>
    )
  }
  const rows = data.log.filter((m) => m.channel === channel)

  return (
    <>
      <Head title="Messages" env={env} />

      {data.stopped && (
        <p className="note note-bad" role="alert" style={{ marginTop: 14 }}>
          {data.stopped}
        </p>
      )}

      <div className="sent-today">
        <Allowance icon="message" label="SMS this month" usage={data.month.sms} />
        <Allowance icon="mail" label="Emails this month" usage={data.month.email} />
      </div>
      <p className="sub" style={{ marginTop: 10 }}>
        Shared by all your apps.{' '}
        <Link to="/billing" search={{ tab: 'messages' }}>
          Top up on Billing
        </Link>
      </p>
      <p className="sub" style={{ marginTop: 10 }}>
        Texts start with “{data.smsPrefix}” · Emails come from {data.emailFrom}
      </p>

      {env === 'test' && (
        <section className="card">
          <h2 className="h2">Who gets Test messages?</h2>
          <p className="sub" style={{ marginTop: 4 }}>
            Your team members and anyone added here.
          </p>
          <div className="testers" data-testid="testers">
            {data.testers.map((t) => (
              <span className="pick" key={t}>
                <span>{t}</span>
                {canChange && (
                  <button aria-label={`Remove ${t}`} disabled={action.busy} onClick={() => remove(t)}>
                    <Icon name="close" size={12} />
                  </button>
                )}
              </span>
            ))}
            {canChange && (
              <form className="row" onSubmit={add}>
                <label className="sr" htmlFor="tester">
                  Add test contact
                </label>
                <input id="tester" className="in" required placeholder="Phone number or email" value={contact} onChange={(e) => setContact(e.target.value)} />
                <button className="b" disabled={action.busy}>
                  Add test contact
                </button>
              </form>
            )}
          </div>
          <Problem>{action.error}</Problem>
        </section>
      )}

      <Tabs
        label="Channel"
        value={channel}
        onPick={setChannel}
        options={[
          { id: 'sms', label: 'Texts' },
          { id: 'email', label: 'Emails' },
        ]}
      />
      {rows.length ? (
        <div className="tw" style={{ marginTop: 14 }}>
          <table className="t" data-testid="messages">
            <thead>
              <tr>
                <th scope="col">To</th>
                <th scope="col">Message</th>
                <th scope="col">Status</th>
                <th scope="col">Sent</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="strong nowrap">{m.to}</td>
                  <td className="mut cut" title={m.text}>
                    {m.text}
                  </td>
                  <td className="mut nowrap">
                    <Dot tone={status[m.status].tone} />
                    <span title={m.detail ?? undefined}>
                      {status[m.status].label}
                      {m.status === 'refused' && m.detail && ` · ${m.detail}`}
                    </span>
                  </td>
                  <td className="mut nowrap">{when(m.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sub foot" data-testid="messages">
          No {channel === 'sms' ? 'texts' : 'emails'} sent yet.
        </p>
      )}
    </>
  )
}

/** One kind of message: how many went out today, against what the plan allows. */
/** The workspace's month of one kind of message: the allowance first, then any top-ups. */
function Allowance(props: { icon: 'message' | 'mail'; label: string; usage: MessageUsage }) {
  const { used, allowance, topUps } = props.usage
  const total = allowance + topUps
  const full = used >= total
  return (
    <div className="card">
      <span className="ico-tile">
        <Icon name={props.icon} />
      </span>
      <div>
        <p className="sub">{props.label}</p>
        <b>
          {count(used)}{' '}
          <span className="sub">
            of {count(allowance)}
            {topUps ? ` + ${count(topUps)} top-up` : ''}
          </span>
        </b>
        <span className={`track${full ? ' full' : ''}`}>
          <span style={{ width: `${Math.min(100, (used / Math.max(1, total)) * 100)}%` }} />
        </span>
      </div>
    </div>
  )
}
