import type { ChatMessage, Selection } from '@bms/shared/workspace'

/** The builder's entry in the chat of one kind, such as a version or a question. */
export type Of<Kind extends ChatMessage['kind']> = Extract<ChatMessage, { role: 'assistant'; kind: Kind }>
export type BudgetChoice = 'approve' | 'simple' | 'stop'

/** What the chat needs to know and what the owner can do from inside it. Each action resolves to true when it worked. */
export type ChatActions = {
  appId: string
  canEdit: boolean
  busy: boolean
  /** Why the last action was refused, said next to where it was taken. */
  error: string | null
  undo: () => Promise<boolean>
  restore: (version: number) => Promise<boolean>
  answer: (questionId: string, answers: Record<string, string>) => Promise<boolean>
  retry: (runId: string) => Promise<boolean>
  budget: (runId: string, choice: BudgetChoice) => Promise<boolean>
}

/** How a picked element reads in the chat: Button · “Book now”. */
export const picked = (selection: Selection) => (selection.text ? `${selection.component} · “${selection.text}”` : selection.component)
