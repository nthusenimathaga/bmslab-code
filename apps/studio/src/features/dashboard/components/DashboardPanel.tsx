import type { Env, Section } from '@bms/shared/dashboard'
import { Link } from '@tanstack/react-router'
import { Icon } from '../../../components/Icon'
import { sectionList, type SectionProps } from '../sections'
import { Connections } from './Connections'
import { Data } from './Data'
import { Domain } from './Domain'
import { Files } from './Files'
import { Logs } from './Logs'
import { Messages } from './Messages'
import { Overview } from './Overview'
import { Payments } from './Payments'
import { Settings } from './Settings'
import { Users } from './Users'

const pages: Record<Section, (props: SectionProps) => React.ReactNode> = {
  overview: Overview,
  data: Data,
  users: Users,
  files: Files,
  payments: Payments,
  messages: Messages,
  domain: Domain,
  connections: Connections,
  logs: Logs,
  settings: Settings,
}

/** The dashboard, in the place of the preview: its menu on the left and one section beside it. */
export function DashboardPanel(props: { appId: string; env: Env; section: Section; canEdit: boolean; go: (section: Section) => void }) {
  const Page = pages[props.section]
  return (
    <section className="wk-view" aria-label="Dashboard">
      <div className="dash">
        <nav aria-label="Dashboard sections">
          <ul>
            {sectionList.map((s) => (
              <li key={s.id}>
                <Link
                  to="/apps/$appId"
                  params={{ appId: props.appId }}
                  search={(now) => ({ ...now, view: 'dashboard' as const, section: s.id })}
                  replace
                  aria-current={s.id === props.section ? 'page' : undefined}
                >
                  <Icon name={s.icon} size={15} />
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {/* A section starts afresh when the owner moves between sections or between Test and Live. */}
        <main key={`${props.section}.${props.env}`}>
          <Page appId={props.appId} env={props.env} canEdit={props.canEdit} canChange={props.canEdit && props.env === 'test'} go={props.go} />
        </main>
      </div>
    </section>
  )
}
