import type { Env } from '@bms/shared/dashboard'
import type { WorkspaceView } from '@bms/shared/workspace'
import { Link } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { Icon } from '../../../components/Icon'
import { useDismiss } from '../../../lib/hooks'
import { SharePopup } from '../../workspace/components/ShareMenu'
import { PublishDialog } from './PublishDialog'

const waiting = { review: 'In review', rolling: 'Going live…' } as const

/**
 * Publish, and beside it the menu that holds Share and Restore a version. While a release is
 * waiting on someone or going out, the button leads to it instead.
 */
export function PublishButton({ appId, name, env, live, canEdit }: { appId: string; name: string; env: Env; live: WorkspaceView['live']; canEdit: boolean }) {
  const [open, setOpen] = useState<'menu' | 'share' | 'publish' | null>(null)
  const ref = useDismiss(
    open === 'menu' || open === 'share',
    useCallback(() => setOpen(null), []),
  )
  const off = env === 'live' || !canEdit
  return (
    <div className={`pub${off ? ' off' : ''}`} ref={ref}>
      {env === 'live' ? (
        <span className="pub-main" aria-disabled="true" title="Switch to Test to publish changes">
          Publish
        </span>
      ) : live.release ? (
        <Link className="pub-main" to="/apps/$appId/release" params={{ appId }}>
          {waiting[live.release]}
        </Link>
      ) : (
        <button className="pub-main" disabled={!canEdit} onClick={() => setOpen('publish')}>
          Publish
        </button>
      )}
      <button className="pub-more" aria-haspopup="menu" aria-expanded={open === 'menu'} aria-label="More publish options" onClick={() => setOpen(open === 'menu' ? null : 'menu')}>
        <Icon name="chevronDown" size={14} stroke={2} />
      </button>
      {open === 'menu' && (
        <div className="menu" role="menu" aria-label="Publish options">
          <button role="menuitem" onClick={() => setOpen('share')}>
            <Icon name="share" size={15} />
            Share
          </button>
          <Link role="menuitem" to="/apps/$appId/history" params={{ appId }}>
            <Icon name="history" size={15} />
            Restore a version
          </Link>
          {(live.version !== null || live.release) && (
            <Link role="menuitem" to="/apps/$appId/release" params={{ appId }}>
              <Icon name="globe" size={15} />
              Latest release
            </Link>
          )}
        </div>
      )}
      {open === 'share' && <SharePopup appId={appId} name={name} onClose={() => setOpen(null)} />}
      {open === 'publish' && <PublishDialog appId={appId} onClose={() => setOpen(null)} />}
    </div>
  )
}
