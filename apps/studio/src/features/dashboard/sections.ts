import type { Env, Section } from '@bms/shared/dashboard'
import type { Icon } from '../../components/Icon'

type IconName = Parameters<typeof Icon>[0]['name']

/** The dashboard's sections, in the order its menu lists them. */
export const sectionList: { id: Section; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'data', label: 'Database', icon: 'data' },
  { id: 'users', label: 'Users', icon: 'users' },
  { id: 'files', label: 'Files', icon: 'folder' },
  { id: 'payments', label: 'Payments', icon: 'payments' },
  { id: 'messages', label: 'Messages', icon: 'message' },
  { id: 'domain', label: 'Web Address', icon: 'globe' },
  { id: 'connections', label: 'Linked Services', icon: 'plug' },
  { id: 'logs', label: 'Activity History', icon: 'logs' },
  { id: 'settings', label: 'Settings', icon: 'sliders' },
]

/** What every section is told: whose data to show, and whether this person may change it. */
export type SectionProps = {
  appId: string
  env: Env
  /** True in Test for someone who may edit. In Live nothing can be changed from the studio. */
  canChange: boolean
  /** May pause the app and manage what only owners manage. */
  canEdit: boolean
  go: (section: Section) => void
}
