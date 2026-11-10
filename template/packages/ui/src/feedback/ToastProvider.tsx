import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../foundations/cn'
import { subscribeToModals, topModal } from './modalStack'
import { Toast, type ToastAction, type ToastTone } from './Toast'

export type ToastOptions = {
  message: ReactNode
  tone?: ToastTone
  /** One button, such as Undo. Pressing it also takes the toast away. */
  action?: ToastAction
  /** Milliseconds on screen, 5000 unless set. With 0 the toast stays until its close button is pressed. */
  duration?: number
}

export type ShowToast = (options: ToastOptions) => void

/** Call it as `toast({ message })`. It also carries itself as `.toast`, so `const { toast } = useToast()` works too. */
export type ToastApi = ShowToast & { toast: ShowToast }

type Entry = ToastOptions & { id: number }

const defaultDuration = 5000
/** More than this at once would cover the page; the oldest give way. */
const mostShown = 3

const ToastContext = createContext<ToastApi | null>(null)

/** Shows a toast at the bottom of the screen. Needs `ToastProvider` above it. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast needs <ToastProvider> above it. Mount it once, inside <KitProvider>.')
  return api
}

function TimedToast({ entry, onDone }: { entry: Entry; onDone: (id: number) => void }) {
  const { id, message, tone, action, duration = defaultDuration } = entry
  // The clock stops while the pointer or the keyboard is on the toast, so there is time to read and act.
  const [held, setHeld] = useState(false)
  const stays = duration <= 0

  useEffect(() => {
    if (held || stays) return
    const timer = setTimeout(() => onDone(id), duration)
    return () => clearTimeout(timer)
  }, [held, stays, duration, id, onDone])

  return (
    <Toast
      message={message}
      tone={tone}
      action={
        action && {
          label: action.label,
          onAction: () => {
            action.onAction()
            onDone(id)
          },
        }
      }
      onDismiss={stays ? () => onDone(id) : undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    />
  )
}

export type ToastProviderProps = {
  /** Added to the strip along the bottom of the screen that holds the toasts. */
  className?: string
  children: ReactNode
}

/** Draws the toasts for the whole app. Mount it once, inside `KitProvider`, around everything else. */
export function ToastProvider({ className, children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<Entry[]>([])
  const nextId = useRef(0)

  const remove = useCallback((id: number) => {
    setToasts((list) => list.filter((entry) => entry.id !== id))
  }, [])

  const api = useMemo<ToastApi>(() => {
    const show: ShowToast = (options) => {
      const id = nextId.current++
      setToasts((list) => [...list, { ...options, id }].slice(-mostShown))
    }
    return Object.assign((options: ToastOptions) => show(options), { toast: show })
  }, [])

  // An open dialog or sheet sits above the rest of the page and blocks it, so while one is open
  // the toasts are drawn inside it. They are never moved outside .kit, where the colours would be lost.
  const modal = useSyncExternalStore(subscribeToModals, topModal, () => null)
  const region = (
    <div className={cn('k-toasts', className)}>
      {toasts.map((entry) => (
        <TimedToast key={entry.id} entry={entry} onDone={remove} />
      ))}
    </div>
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      {modal ? createPortal(region, modal) : region}
    </ToastContext.Provider>
  )
}
