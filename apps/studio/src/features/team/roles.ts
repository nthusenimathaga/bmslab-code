import type { Role } from '../../lib/api'

export const roleNames: Record<Role, string> = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' }
export const roleOrder: Role[] = ['editor', 'viewer', 'owner']
