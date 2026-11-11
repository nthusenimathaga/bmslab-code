// What the salon's web app and server agree on: the booking rules and the shapes they exchange.
import { z } from 'zod'

/** Appointments start on the half hour. */
export const SLOT_MINUTES = 30
/** How far ahead a customer can book. */
export const BOOKING_WINDOW_DAYS = 60
/** A customer can change or cancel until this many hours before the appointment. */
export const CANCEL_HOURS = 24

/** Opening hours by weekday (0 is Sunday) as minutes after midnight, or null when closed. */
export const openingHours: readonly (readonly [open: number, close: number] | null)[] = [
  null,
  [8 * 60, 17 * 60],
  [8 * 60, 17 * 60],
  [8 * 60, 17 * 60],
  [8 * 60, 17 * 60],
  [8 * 60, 17 * 60],
  [8 * 60, 14 * 60],
]

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** The weekday of a calendar date written as YYYY-MM-DD: 0 is Sunday. */
export function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay()
}

/** The times a service of this length can start on a day, so that it ends by closing time. */
export function slotTimes(isoDate: string, serviceMinutes: number): string[] {
  const hours = openingHours[weekdayOf(isoDate)]
  if (!hours) return []
  const times: string[] = []
  for (let start = hours[0]; start + serviceMinutes <= hours[1]; start += SLOT_MINUTES) times.push(clock(start))
  return times
}

/** The deposit that holds a booking: a quarter of the price, to the nearest rand. */
export const depositFor = (priceCents: number) => Math.round(priceCents / 400) * 100

export const bookingRequest = z.object({
  serviceId: z.uuid(),
  stylistId: z.uuid(),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  note: z.string().trim().max(280).optional(),
})
export type BookingRequest = z.infer<typeof bookingRequest>

export const bookingStatusChange = z.object({ status: z.enum(['completed', 'no_show']) })

export type Service = { id: string; name: string; description: string | null; minutes: number; priceCents: number }
export type Stylist = { id: string; name: string }
export type Slot = { time: string; available: boolean }
export type BookingStatus = 'booked' | 'cancelled' | 'completed' | 'no_show'

export type Booking = {
  id: string
  service: string
  stylist: string
  /** ISO timestamp. */
  startsAt: string
  minutes: number
  priceCents: number
  status: BookingStatus
  note: string | null
  /** Whether the customer may still cancel it. */
  canCancel: boolean
  depositCents: number
  /** True once the payment provider has confirmed the deposit. */
  depositPaid: boolean
}

/** A booking as the owner sees it, with who it is for. */
export type OwnerBooking = Booking & { customerName: string | null; customerPhone: string | null }

export type OwnerSummary = { today: number; upcoming: number; weekValueCents: number }

export type User = { id: string; phone: string | null; email: string | null; name: string | null; role: string }
