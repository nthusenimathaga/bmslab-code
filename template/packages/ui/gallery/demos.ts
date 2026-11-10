import type { ComponentType } from 'react'
import { AtomsDemo } from './atoms'
import { AuthDemo } from './auth'
import { DataDemo } from './data'
import { FeedbackDemo } from './feedback'
import { InputsDemo } from './inputs'
import { LayoutsDemo } from './layouts'
import { FoundationsDemo } from './parts'
import { PagesDemo } from './pages'

/** One gallery page per kit group. Each group adds its own demo here. */
export const demos: { id: string; title: string; component: ComponentType }[] = [
  { id: 'foundations', title: 'Foundations', component: FoundationsDemo },
  { id: 'atoms', title: 'Atoms', component: AtomsDemo },
  { id: 'inputs', title: 'SA inputs', component: InputsDemo },
  { id: 'feedback', title: 'Feedback', component: FeedbackDemo },
  { id: 'data', title: 'Data', component: DataDemo },
  { id: 'auth', title: 'Auth', component: AuthDemo },
  { id: 'layouts', title: 'Layouts', component: LayoutsDemo },
  { id: 'pages', title: 'Pages', component: PagesDemo },
]
