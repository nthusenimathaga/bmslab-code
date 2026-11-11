import type { Messages as MessagesData, MessageEntry } from '@bms/shared/dashboard'
import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { when } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Tabs, Waiting } from './parts'

const status: Record<MessageEntry['status'], { label: string; tone: 'green' | 'red' | 'grey' }> = {
  sent: { label: 'Sent', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  dropped: { label: 'Not sent · not a tester', tone: 'grey' },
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
      <Head title="Messages" env={env}>
        {env === 'test' && <span className="sub">Test messages only go to your team and your testers</span>}
      </Head>

      <div className="facts3">
        <div className="card">
          <p className="sub">Texts start with</p>
          <b>{data.smsPrefix}</b>
          <p className="sub">South African networks show a number, not a name, so each text names your business.</p>
        </div>
        <div className="card">
          <p className="sub">Emails come from</p>
          <b style={{ fontWeight: 500 }}>{data.emailFrom}</b>
          <p className="sub">Replies go to your business email.</p>
        </div>
        <div className="card">
          <p className="sub">Sent today</p>
          <b style={{ fontVariantNumeric: 'tabular-nums' }}>
            {data.today.sms} SMS · {data.today.email} email
          </b>
        </div>
      </div>

      {env === 'test' && (
        <>
          <h2 className="h2 gap">Testers</h2>
          <p className="lead">Numbers and addresses that may receive what the test version sends. Your team always can.</p>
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
                  Add a tester
                </label>
                <input id="tester" className="in" required placeholder="Phone number or email" value={contact} onChange={(e) => setContact(e.target.value)} />
                <button className="b" disabled={action.busy}>
                  Add tester
                </button>
              </form>
            )}
          </div>
          <Problem>{action.error}</Problem>
        </>
      )}

      <Tabs
        label="Channel"
        value={channel}
        onPick={setChannel}
        options={[
          { id: 'sms', label: 'SMS' },
          { id: 'email', label: 'Email' },
        ]}
      />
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
                  {status[m.status].label}
                </td>
                <td className="mut nowrap">{when(m.at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="sub foot">Nothing sent by {channel === 'sms' ? 'SMS' : 'email'} yet.</p>}
    </>
  )
}
