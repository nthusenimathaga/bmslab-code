import type { BookingStatus, OwnerBooking, OwnerSummary } from '@app/shared'
import {
  AppShell,
  Badge,
  DataTable,
  DateInput,
  ErrorState,
  PageHeader,
  StatCard,
  useToast,
  type BadgeTone,
} from '@app/ui'
import { formatPhone, formatRand, formatTime, toIsoDate } from '@app/ui/formats'
import { useState } from 'react'
import { Navigate } from 'react-router'
import { api, useApi, type ApiError } from '../../lib/api'
import { useOwnerShell } from '../../lib/ownerShell'
import { isStaff, useSession } from '../../lib/session'

const statusLabel: Record<BookingStatus, string> = {
  booked: 'Booked',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
}
const statusTone: Record<BookingStatus, BadgeTone> = {
  booked: 'info',
  completed: 'success',
  cancelled: 'neutral',
  no_show: 'danger',
}

export default function Today() {
  const { user } = useSession()
  const shell = useOwnerShell('today')
  const toast = useToast()
  const [date, setDate] = useState(() => toIsoDate(new Date()))
  const staff = isStaff(user)
  const day = useApi<{ bookings: OwnerBooking[] }>(staff ? `/api/owner/bookings?date=${date}` : null)
  const summary = useApi<OwnerSummary>(staff ? '/api/owner/summary' : null)

  if (user === undefined) return null
  if (!user) return <Navigate to="/sign-in?next=/owner" replace />
  if (!staff) return <Navigate to="/" replace />

  const change = async (booking: OwnerBooking, path: string, body: object | undefined, done: string) => {
    try {
      await api(`/api/${path}`, { method: 'POST', body })
      toast({ message: done, tone: 'success' })
      day.reload()
      summary.reload()
    } catch (err) {
      toast({ message: (err as ApiError).message, tone: 'danger' })
    }
  }

  return (
    <AppShell {...shell}>
      <PageHeader
        title="Today"
        description="Bookings for the day you choose."
        actions={<DateInput label="Day" hideLabel value={date} onChange={(next) => next && setDate(next)} />}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Bookings today" value={summary.data?.today ?? '–'} />
        <StatCard label="Upcoming" value={summary.data?.upcoming ?? '–'} />
        <StatCard label="Booked this week" value={summary.data ? formatRand(summary.data.weekValueCents) : '–'} />
      </div>
      {day.error ? (
        <ErrorState description={day.error.message} onRetry={day.reload} />
      ) : (
        <DataTable
          caption="Bookings"
          rows={day.data?.bookings ?? []}
          rowKey={(b) => b.id}
          rowLabel={(b) => `${b.customerName ?? 'Customer'} at ${formatTime(b.startsAt)}`}
          loading={day.loading && !day.data}
          empty="No bookings on this day."
          defaultSort={{ key: 'time', direction: 'asc' }}
          columns={[
            { key: 'time', header: 'Time', cell: (b) => formatTime(b.startsAt), sortValue: (b) => b.startsAt },
            {
              key: 'customer',
              header: 'Customer',
              rowHeader: true,
              cell: (b) => b.customerName ?? 'No name yet',
              sortValue: (b) => b.customerName ?? '',
            },
            { key: 'phone', header: 'Phone', cell: (b) => (b.customerPhone ? formatPhone(b.customerPhone) : '') },
            { key: 'service', header: 'Service', cell: (b) => b.service, sortValue: (b) => b.service },
            { key: 'stylist', header: 'Stylist', cell: (b) => b.stylist, sortValue: (b) => b.stylist },
            {
              key: 'status',
              header: 'Status',
              cell: (b) => (
                <Badge tone={statusTone[b.status]} dot>
                  {statusLabel[b.status]}
                </Badge>
              ),
            },
            { key: 'price', header: 'Price', align: 'end', cell: (b) => formatRand(b.priceCents), sortValue: (b) => b.priceCents },
            { key: 'deposit', header: 'Deposit', cell: (b) => (b.depositPaid ? 'Paid' : b.depositCents ? `${formatRand(b.depositCents)} due` : '') },
          ]}
          rowMenu={(b) =>
            b.status === 'booked'
              ? [
                  {
                    label: 'Mark completed',
                    icon: 'check',
                    onSelect: () => change(b, `owner/bookings/${b.id}/status`, { status: 'completed' }, 'Marked completed'),
                  },
                  {
                    label: 'Send reminder',
                    onSelect: () => change(b, `owner/bookings/${b.id}/remind`, undefined, 'Reminder sent'),
                  },
                  {
                    label: 'Mark no-show',
                    onSelect: () => change(b, `owner/bookings/${b.id}/status`, { status: 'no_show' }, 'Marked as a no-show'),
                  },
                  {
                    label: 'Cancel booking',
                    icon: 'x',
                    danger: true,
                    onSelect: () => change(b, `bookings/${b.id}/cancel`, undefined, 'Booking cancelled'),
                  },
                ]
              : []
          }
        />
      )}
    </AppShell>
  )
}
