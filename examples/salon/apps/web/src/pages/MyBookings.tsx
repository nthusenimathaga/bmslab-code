import type { Booking, BookingStatus } from '@app/shared'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Heading,
  ItemList,
  ListItem,
  PublicShell,
  Spinner,
  useToast,
  type BadgeTone,
} from '@app/ui'
import { formatDate, formatRand, formatTime } from '@app/ui/formats'
import { useState } from 'react'
import { Navigate } from 'react-router'
import { api, useApi, type ApiError } from '../lib/api'
import { HeaderActions } from '../lib/HeaderActions'
import { salon } from '../lib/salon'
import { useSession } from '../lib/session'

const status: Record<BookingStatus, { label: string; tone: BadgeTone }> = {
  booked: { label: 'Booked', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  no_show: { label: 'Missed', tone: 'danger' },
}

export default function MyBookings() {
  const { user } = useSession()
  const toast = useToast()
  const mine = useApi<{ bookings: Booking[] }>(user ? '/api/bookings/mine' : null)
  const [cancelling, setCancelling] = useState<Booking>()
  const [busy, setBusy] = useState(false)

  if (user === undefined) return null
  if (!user) return <Navigate to="/sign-in?next=/my-bookings" replace />

  const cancel = async () => {
    if (!cancelling) return
    setBusy(true)
    try {
      await api(`/api/bookings/${cancelling.id}/cancel`, { method: 'POST' })
      toast({ message: 'Booking cancelled', tone: 'success' })
      mine.reload()
    } catch (err) {
      toast({ message: (err as ApiError).message, tone: 'danger' })
    } finally {
      setBusy(false)
      setCancelling(undefined)
    }
  }

  const payDeposit = async (booking: Booking) => {
    setBusy(true)
    try {
      const { url } = await api<{ url: string }>(`/api/bookings/${booking.id}/deposit`, { method: 'POST' })
      window.location.assign(url)
    } catch (err) {
      toast({ message: (err as ApiError).message, tone: 'danger' })
      setBusy(false)
    }
  }

  const bookings = mine.data?.bookings
  return (
    <PublicShell brand={salon.name} actions={<HeaderActions />} width="narrow">
      <div className="flex flex-col gap-4 py-6">
        <Heading level={1}>My bookings</Heading>
        {mine.error ? (
          <ErrorState description={mine.error.message} onRetry={mine.reload} />
        ) : !bookings ? (
          <Spinner label="Loading your bookings" />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="No bookings yet"
            description="When you book an appointment it shows up here."
            action={{ label: 'Book now', href: '/book' }}
          />
        ) : (
          <ItemList aria-label="My bookings">
            {bookings.map((booking) => (
              <ListItem
                key={booking.id}
                title={`${booking.service} with ${booking.stylist}`}
                subtitle={`${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}`}
                trailing={
                  <>
                    <Badge tone={status[booking.status].tone}>{status[booking.status].label}</Badge>
                    {booking.depositPaid ? (
                      <Badge tone="success">Deposit paid</Badge>
                    ) : (
                      booking.status === 'booked' &&
                      booking.depositCents > 0 && (
                        <Button size="sm" loading={busy} onClick={() => payDeposit(booking)}>
                          Pay {formatRand(booking.depositCents)} deposit
                        </Button>
                      )
                    )}
                    {booking.canCancel && (
                      <Button variant="secondary" size="sm" onClick={() => setCancelling(booking)}>
                        Cancel
                      </Button>
                    )}
                  </>
                }
              />
            ))}
          </ItemList>
        )}
      </div>
      <ConfirmDialog
        open={cancelling !== undefined}
        destructive
        loading={busy}
        title="Cancel this booking?"
        description={
          cancelling
            ? `${cancelling.service} on ${formatDate(cancelling.startsAt)} at ${formatTime(cancelling.startsAt)}. The time goes back to other customers.`
            : ''
        }
        confirmLabel="Cancel booking"
        cancelLabel="Keep it"
        onConfirm={cancel}
        onClose={() => setCancelling(undefined)}
      />
    </PublicShell>
  )
}
