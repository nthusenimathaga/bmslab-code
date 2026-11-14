import type { Preflight, Release } from '@bms/shared/publish'
import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { rand } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import { useLoad } from '../../dashboard/useLoad'
import { Popup } from '../../workspace/components/Popup'
import { CheckMark } from './CheckMark'

/** Publish: the version, where it will live, and the checklist that has to be clear first. */
export function PublishDialog({ appId, onClose }: { appId: string; onClose: () => void }) {
  const router = useRouter()
  const { data, refusal } = useLoad<Preflight>(`/apps/${appId}/publish`)
  const [understood, setUnderstood] = useState(false)
  const [extra, setExtra] = useState(false)
  const action = useAction()
  const ready = Boolean(data?.canPublish) && (!data?.first || understood) && (!data?.extra || extra)

  const publish = async () => {
    const ok = await action.run(() => api<Release>(`/apps/${appId}/publish`, { body: { understood, extra } }))
    if (ok) await router.navigate({ to: '/apps/$appId/release', params: { appId } })
  }

  return (
    <Popup title="Publish" slim onClose={onClose}>
      {!data ? (
        <p className="sub pub-wait" role="status">
          {refusal ? refusal.message : 'Checking that your Online data stays safe with this version…'}
        </p>
      ) : (
        <>
          <p className="sub" style={{ marginTop: 4, fontSize: 13 }}>
            {data.version === null ? 'Build your app first' : `Version ${data.version}`}
          </p>
          {data.address && (
            <div className="pub-addr">
              <Icon name="globe" size={15} />
              <b>{data.address}</b>
              <Link to="/apps/$appId" params={{ appId }} search={{ view: 'dashboard', section: 'domain' }} onClick={onClose}>
                Change
              </Link>
            </div>
          )}
          <ul className="pub-checks" data-testid="publish-checks">
            {data.checks.map((check) => (
              <li key={check.id} data-state={check.state}>
                <CheckMark state={check.state} />
                <span>{check.text}</span>
                {check.fix === 'builder' && check.state !== 'pass' && (
                  <button className="link" onClick={onClose}>
                    Fix
                  </button>
                )}
                {check.fix === 'billing' && check.state !== 'pass' && (
                  <Link to="/billing" onClick={onClose}>
                    Fix
                  </Link>
                )}
                {check.fix && check.fix !== 'builder' && check.fix !== 'billing' && check.state !== 'pass' && (
                  <Link to="/apps/$appId" params={{ appId }} search={{ view: 'dashboard', section: check.fix }} onClick={onClose}>
                    Fix
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {data.first && data.canPublish && (
            <label className="pub-know">
              <input type="checkbox" className="ck" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />I understand Online data starts
              empty (Test records stay in Test)
            </label>
          )}
          {data.extra && data.canPublish && (
            <label className="pub-know">
              <input type="checkbox" className="ck" checked={extra} onChange={(e) => setExtra(e.target.checked)} />
              Your plan includes {data.extra.included} published apps. This one is {rand(data.extra.monthlyCents)} a month, and {rand(data.extra.todayCents)} for
              the rest of this month, charged to your card when it goes online.
            </label>
          )}
          {data.review && data.canPublish && (
            <p className="sub" style={{ marginTop: 12, lineHeight: 1.5 }}>
              {'Our team checks your app before it goes online for customers.'}
            </p>
          )}
          <Problem>{action.error}</Problem>
        </>
      )}
      <div className="row end" style={{ marginTop: 20 }}>
        <button className="b" onClick={onClose}>
          Cancel
        </button>
        <button className="b pub-go" disabled={!ready || action.busy} onClick={publish}>
          {action.busy ? 'Publishing…' : 'Publish'}
        </button>
      </div>
    </Popup>
  )
}
