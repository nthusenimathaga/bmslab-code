import type { Env } from '@bms/shared/dashboard'
import type { ChatMessage, ChatSummary, ChatView, RunEvent, Selection, WorkspaceView } from '@bms/shared/workspace'
import { useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { useAction } from '../../lib/hooks'
import type { ChatActions } from './chat'
import type { Draft } from './components/Composer'
import { usePreview } from './usePreview'

const newest = (chats: ChatSummary[]) => chats.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
const openQuestion = (m: ChatMessage) => m.kind === 'question' && m.answers === null

/**
 * The builder's screen for one app: the workspace and the chat on screen, kept up to date as the
 * builder works, and what the owner can do from here. `search.chat` is the chat the address asks for.
 */
export function useWorkspace(appId: string, loaded: WorkspaceView, search: { chat?: string }) {
  const router = useRouter()
  const [ws, setWs] = useState<WorkspaceView>(loaded)
  const [chat, setChat] = useState<ChatView | null>(null)
  const [live, setLive] = useState<{ runId: string; text: string } | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selection, setSelection] = useState<Selection | null>(null)
  // Test or Live. The platform remembers it for this person and this app.
  // Live exists only once something has been published, so before that it is always Test.
  const [chosen, setEnvState] = useState<Env>(loaded.env)
  const env: Env = ws.live.version === null ? 'test' : chosen
  const action = useAction()
  const { setError } = action
  const end = useRef<HTMLDivElement>(null)

  // The chat on screen: the one asked for, else the one being worked in, else the newest.
  const chatId = search.chat ?? ws.run?.chatId ?? newest(ws.chats)?.id ?? null
  const shown = useRef(chatId)
  shown.current = chatId
  const openChat = useCallback(
    (id: string) => router.navigate({ to: '/apps/$appId', params: { appId }, search: (now) => ({ ...now, chat: id }), replace: true }),
    [router, appId],
  )

  // Once a chat is on screen it stays put, even when another chat's run starts or ends.
  useEffect(() => {
    if (!search.chat && chatId) void openChat(chatId)
  }, [search.chat, chatId, openChat])

  useEffect(() => {
    setChat((now) => (now?.id === chatId ? now : null))
    if (!chatId) return
    let stale = false
    api<ChatView>(`/apps/${appId}/chats/${chatId}`).then(
      (loaded) => {
        if (!stale) setChat(loaded)
      },
      (err: unknown) => {
        if (!stale) setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      },
    )
    return () => {
      stale = true
    }
  }, [appId, chatId, setError])

  /** Read the workspace and the open chat again. */
  const reads = useRef(0)
  const refresh = useCallback(async () => {
    const read = ++reads.current
    const id = shown.current
    const [nextWs, nextChat] = await Promise.all([
      api<WorkspaceView>(`/apps/${appId}/workspace`),
      id ? api<ChatView>(`/apps/${appId}/chats/${id}`) : null,
    ])
    // A later read has started since; its answer is the newer one.
    if (read !== reads.current) return
    setWs(nextWs)
    if (nextChat && shown.current === id) setChat(nextChat)
  }, [appId])

  // A read that fails is made up by the next one: the builder's next event, or the owner's next look.
  const catchUp = useCallback(() => refresh().catch(() => undefined), [refresh])

  // The builder reports as it works. What it is doing shows at once; anything else means the
  // chat or the app has changed.
  useEffect(() => {
    const events = new EventSource(`/api/apps/${appId}/events`)
    events.onmessage = (e: MessageEvent<string>) => {
      let event: RunEvent
      try {
        event = JSON.parse(e.data) as RunEvent
      } catch {
        return
      }
      if (event.type === 'activity') setLive({ runId: event.runId, text: event.data.text })
      else void catchUp()
    }
    // A tab in the background can miss events, so look again when the owner comes back to it.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void catchUp()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      events.close()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [appId, catchUp])

  // Select is for one pick: once the owner has clicked something in the app, it turns off again.
  // In Live the frame shows the published app at its own address, which needs no pass.
  const framed = env === 'live' ? { url: ws.live.version === null ? null : ws.live.url, version: ws.live.version, pass: '' } : { url: ws.version === null ? null : ws.previewUrl, version: ws.version, pass: ws.previewPass }
  const preview = usePreview(
    framed.url,
    framed.version,
    (picked) => {
      setSelection(picked)
      select(false)
    },
    framed.pass,
  )
  const setEnv = (next: Env) => {
    setEnvState(next)
    setSelecting(false)
    void api(`/apps/${appId}/env`, { method: 'PUT', body: { env: next } }).catch(() => undefined)
  }
  function select(on: boolean) {
    setSelecting(on)
    preview.post({ bms: 'select', on })
  }

  // This chat's run, and where it stands. The workspace names one run; a second chat waiting
  // behind it is known only by its state in the list of chats.
  const run = ws.run?.chatId === chatId ? ws.run : null
  const state = run?.status ?? ws.chats.find((c) => c.id === chatId)?.state ?? 'idle'
  const asked = state === 'waiting' ? chat?.messages.findLast(openQuestion) : undefined
  const question = asked?.kind === 'question' && asked.asked.length === 1 ? asked : null
  const blocked = state === 'queued' || state === 'running' || state === 'paused' || (state === 'waiting' && !question)
  const doing =
    state === 'running'
      ? ((live?.runId === run?.id ? live?.text : run?.activity) ?? 'Building…')
      : state === 'queued'
        ? (run ? run.ahead > 0 : ws.run !== null)
          ? 'Waiting for other chat to finish'
          : 'Waiting to start'
        : null

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [chat?.messages.length, doing])

  /** Do something that changes the chat, then read the workspace again, since the run has moved on. */
  const act = async (work: () => Promise<ChatView | void>) => {
    const ok = await action.run(async () => {
      const next = await work()
      if (next && next.id === shown.current) setChat(next)
    })
    if (ok) await catchUp()
    return ok
  }

  const send = async ({ text, mode, attachment }: Draft) => {
    const ok = await act(async () => {
      if (question) {
        return api<ChatView>(`/apps/${appId}/questions/${question.questionId}/answer`, {
          body: { answers: { [question.asked[0]!.question]: text } },
        })
      }
      // The first message of an app with no chats starts one.
      const id = chatId ?? (await api<{ id: string }>(`/apps/${appId}/chats`, { method: 'POST' })).id
      const next = await api<ChatView>(`/apps/${appId}/chats/${id}/messages`, {
        body: { text, mode, attachment, ...(selection && { selection }) },
      })
      if (id !== chatId) {
        setChat(next)
        await openChat(id)
      }
      return next
    })
    if (ok) setSelection(null)
    return ok
  }

  const newChat = () =>
    act(async () => {
      const { id } = await api<{ id: string }>(`/apps/${appId}/chats`, { method: 'POST' })
      await openChat(id)
    })

  const on: ChatActions = {
    appId,
    canEdit: ws.app.canEdit,
    busy: action.busy,
    balance: ws.balance,
    undo: () =>
      act(async () => {
        await api(`/apps/${appId}/versions/undo`, { method: 'POST' })
      }),
    restore: (version) =>
      act(async () => {
        await api(`/apps/${appId}/versions/${version}/restore`, { method: 'POST' })
      }),
    answer: (questionId, answers) => act(() => api<ChatView>(`/apps/${appId}/questions/${questionId}/answer`, { body: { answers } })),
    retry: (runId) => act(() => api<ChatView>(`/apps/${appId}/runs/${runId}/retry`, { method: 'POST' })),
    budget: (runId, choice) => act(() => api<ChatView>(`/apps/${appId}/runs/${runId}/budget`, { body: { choice } })),
  }

  return { ws, env, setEnv, chat, chatId, openChat, newChat, preview, selecting, selection, select, setSelection, state, question, blocked, doing, end, on, send, action }
}
