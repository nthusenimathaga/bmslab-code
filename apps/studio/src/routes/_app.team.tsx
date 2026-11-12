import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { TopBar } from '../components/TopBar'
import { InviteDialog } from '../features/team/components/InviteDialog'
import { TeamTable } from '../features/team/components/TeamTable'
import { api, type Team as TeamData } from '../lib/api'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/team')({
  loader: () => api<TeamData>('/team'),
  component: Team,
})

function Team() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const team = Route.useLoaderData()
  const [notice, setNotice] = useState<string | null>(null)
  const invite = useRef<HTMLDialogElement>(null)
  const action = useAction()

  /** Do something to the team, then show it as it now is. */
  const change = async (fn: () => Promise<unknown>, done?: string) => {
    setNotice(null)
    if (await action.run(fn)) {
      await router.invalidate()
      if (done) setNotice(done)
    }
  }

  return (
    <div className="page">
      <TopBar me={me} current="team" />
      <div className="scroll">
        <main className="main w-1040">
          <div className="row between wrap">
            <div>
              <h1>Team</h1>
              <p className="mut" style={{ marginTop: 4 }}>
                People who help build your apps in BMS Lab.
              </p>
            </div>
            {team.canManage && (
              <button className="b bp" onClick={() => invite.current?.showModal()}>
                <Icon name="plus" size={15} stroke={2} />
                Invite team member
              </button>
            )}
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Problem>{action.error}</Problem>
            {notice && <p className="note note-ok">{notice}</p>}
          </div>

          <TeamTable team={team} busy={action.busy} change={change} />
        </main>
        {team.canManage && (
          <InviteDialog
            dialog={invite}
            onSent={async (email) => {
              await router.invalidate()
              setNotice(`Invite sent to ${email}.`)
            }}
          />
        )}
      </div>
    </div>
  )
}
