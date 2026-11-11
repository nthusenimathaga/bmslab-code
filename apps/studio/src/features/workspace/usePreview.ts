import type { Device, InspectorMessage, Selection } from '@bms/shared/workspace'
import { useEffect, useMemo, useRef, useState } from 'react'

/**
 * The owner's app, shown in a frame. It is served from its own address, so the two sides talk
 * with postMessage and a message is believed only when it comes from that address.
 */

const isText = (value: unknown): value is string => typeof value === 'string'

/** What the frame said, or null when it is not something the inspector sends. */
function heard(data: unknown, origin: string): Exclude<InspectorMessage, { bms: 'select' }> | null {
  if (typeof data !== 'object' || data === null) return null
  const said = data as { bms?: unknown; path?: unknown; selection?: unknown }
  if (said.bms === 'path' && isText(said.path)) {
    // A path that resolves to another site is not a page of this app.
    const inside = said.path.startsWith('/') && URL.canParse(said.path, origin) && new URL(said.path, origin).origin === origin
    return inside ? { bms: 'path', path: said.path } : null
  }
  if (said.bms === 'selected' && typeof said.selection === 'object' && said.selection !== null) {
    const { component, text, source } = said.selection as Record<string, unknown>
    if (isText(component) && isText(text) && isText(source)) return { bms: 'selected', selection: { component, text, source } }
  }
  return null
}

/**
 * One preview frame: where it points, the page it is on, and how to talk to it.
 * `url` is null while there is nothing to show; the frame loads again when `version` changes.
 * A Test version is private, so its address carries `pass`, which the edge swaps for a cookie.
 */
export function usePreview(url: string | null, version: number | null, onSelected?: (selection: Selection) => void, pass = '') {
  const frame = useRef<HTMLIFrameElement>(null)
  const [path, setPath] = useState('/')
  const [reloads, setReloads] = useState(0)
  const [device, setDevice] = useState<Device>('desktop')
  const origin = url ? new URL(url).origin : null

  const page = useRef(path)
  page.current = path
  const picked = useRef(onSelected)
  picked.current = onSelected
  // The pass is renewed as the workspace is read again; a new one must not reload the frame.
  const key = useRef(pass)
  key.current = pass
  const withPass = (address: URL) => {
    if (key.current) address.searchParams.set('t', key.current)
    return address.href
  }

  useEffect(() => {
    if (!origin) return
    const onMessage = (e: MessageEvent<unknown>) => {
      if (e.origin !== origin) return
      const said = heard(e.data, origin)
      if (said?.bms === 'path') setPath(said.path)
      if (said?.bms === 'selected') picked.current?.(said.selection)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [origin])

  // Where the frame starts. It is worked out again only for a reload or a new version, so the
  // owner stays on the page they were looking at; moving about inside the app must not reset it.
  const src = useMemo(() => (url ? withPass(new URL(page.current, url)) : null), [url, version, reloads])

  return {
    frame,
    src,
    /** Changes whenever the frame has to load from scratch. */
    load: `${version}.${reloads}`,
    host: url ? new URL(url).host : '',
    path,
    /** The page being shown, for opening in a tab of its own. */
    address: url ? withPass(new URL(path, url)) : null,
    device,
    setDevice,
    reload: () => setReloads((n) => n + 1),
    post: (message: InspectorMessage) => {
      if (origin) frame.current?.contentWindow?.postMessage(message, origin)
    },
  }
}

export type Preview = ReturnType<typeof usePreview>
