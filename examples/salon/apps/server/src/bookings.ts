import { authUsers, bookings, services, stylists } from '@app/schema'
import {
  BOOKING_WINDOW_DAYS,
  CANCEL_HOURS,
  bookingRequest,
  bookingStatusChange,
  depositFor,
  slotTimes,
  type Booking,
  type OwnerBooking,
  type OwnerSummary,
  type Slot,
} from '@app/shared'
import { formatDate, formatTime, sastToDate, toIsoDate } from '@app/ui/formats'
import { GatewayError, HttpError, appSettings, payments, record, sms } from '@bmslab/sdk'
import { and, asc, eq, gte, isNull, lt, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { auth } from './auth'
import { db } from './db'

/** How the owner's activity log names a person: by first name, or not at all. */
const firstName = (name: string | null) => name?.split(' ')[0] || 'A client'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new HttpError(400, 'invalid_input', result.error.issues[0]?.message ?? 'Invalid input')
  return result.data
}

const bookingColumns = {
  id: bookings.id,
  service: services.name,
  stylist: stylists.name,
  startsAt: bookings.startsAt,
  minutes: services.minutes,
  priceCents: bookings.priceCents,
  status: bookings.status,
  note: bookings.note,
  depositCents: bookings.depositCents,
  depositPaidAt: bookings.depositPaidAt,
}

type BookingRow = Omit<Booking, 'startsAt' | 'canCancel' | 'depositPaid'> & { startsAt: Date; depositPaidAt: Date | null }

const present = <T extends BookingRow>({ depositPaidAt, ...row }: T) => ({
  ...row,
  startsAt: row.startsAt.toISOString(),
  canCancel: row.status === 'booked' && row.startsAt.getTime() - Date.now() > CANCEL_HOURS * HOUR,
  depositPaid: depositPaidAt !== null,
})

/** The start and end of a South African calendar day. */
const dayRange = (isoDate: string) => {
  const start = sastToDate(isoDate, '00:00')
  return [start, new Date(start.getTime() + DAY)] as const
}

/** Which of a day's slots a stylist can still take for a service of this length. */
async function slotsFor(date: string, stylistId: string, minutes: number): Promise<Slot[]> {
  const [dayStart, dayEnd] = dayRange(date)
  const taken = await db
    .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt })
    .from(bookings)
    .where(
      and(
        eq(bookings.stylistId, stylistId),
        eq(bookings.status, 'booked'),
        gte(bookings.startsAt, dayStart),
        lt(bookings.startsAt, dayEnd),
      ),
    )
  const now = Date.now()
  const latest = now + BOOKING_WINDOW_DAYS * DAY
  return slotTimes(date, minutes).map((time) => {
    const start = sastToDate(date, time).getTime()
    const end = start + minutes * 60_000
    const clash = taken.some((b) => start < b.endsAt.getTime() && end > b.startsAt.getTime())
    return { time, available: !clash && start > now && start <= latest }
  })
}

export async function bookingRoutes(app: FastifyInstance) {
  app.get('/api/services', async () => ({
    services: await db
      .select({
        id: services.id,
        name: services.name,
        description: services.description,
        minutes: services.minutes,
        priceCents: services.priceCents,
      })
      .from(services)
      .where(eq(services.active, true))
      .orderBy(asc(services.sortOrder)),
  }))

  app.get('/api/stylists', async () => ({
    stylists: await db
      .select({ id: stylists.id, name: stylists.name })
      .from(stylists)
      .where(eq(stylists.active, true))
      .orderBy(asc(stylists.name)),
  }))

  app.get('/api/availability', async (req) => {
    const query = parse(z.object({ date: z.iso.date(), serviceId: z.uuid(), stylistId: z.uuid() }), req.query)
    const [service] = await db.select().from(services).where(eq(services.id, query.serviceId)).limit(1)
    if (!service) throw new HttpError(404, 'no_service', 'That service is no longer offered.')
    return { slots: await slotsFor(query.date, query.stylistId, service.minutes) }
  })

  app.post('/api/bookings', async (req, reply) => {
    const user = await auth.requireUser(req)
    const body = parse(bookingRequest, req.body)

    const booking = await db.transaction(async (tx) => {
      // Locking the stylist's row makes two people booking the same stylist wait their turn.
      const [stylist] = await tx.select().from(stylists).where(eq(stylists.id, body.stylistId)).for('update').limit(1)
      const [service] = await tx.select().from(services).where(eq(services.id, body.serviceId)).limit(1)
      if (!stylist?.active || !service?.active) {
        throw new HttpError(404, 'not_offered', 'That service or stylist is no longer available.')
      }
      const startsAt = sastToDate(body.date, body.time)
      const slot = (await slotsFor(body.date, stylist.id, service.minutes)).find((s) => s.time === body.time)
      if (!slot) throw new HttpError(400, 'closed', 'The salon is not open then.')
      if (startsAt.getTime() <= Date.now()) throw new HttpError(400, 'past', 'That time has already passed.')
      if (startsAt.getTime() > Date.now() + BOOKING_WINDOW_DAYS * DAY) {
        throw new HttpError(400, 'too_far', `Bookings open ${BOOKING_WINDOW_DAYS} days ahead.`)
      }
      if (!slot.available) throw new HttpError(409, 'slot_taken', 'That time has just been taken. Pick another.')
      const [row] = await tx
        .insert(bookings)
        .values({
          customerId: user.id,
          serviceId: service.id,
          stylistId: stylist.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + service.minutes * 60_000),
          priceCents: service.priceCents,
          depositCents: depositFor(service.priceCents),
          note: body.note || null,
        })
        .returning()
      return { ...row!, service: service.name, stylist: stylist.name, minutes: service.minutes }
    })

    record('booking', `${firstName(user.name)} booked ${booking.service} with ${booking.stylist} on ${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}`)
    if (user.phone) {
      await sms.send({
        to: user.phone,
        text: `You're booked: ${booking.service} with ${booking.stylist} on ${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}. Change or cancel: ${appSettings.url}/my-bookings`,
      })
    }
    return reply.code(201).send({ booking: present(booking) })
  })

  app.get('/api/bookings/mine', async (req) => {
    const user = await auth.requireUser(req)
    const rows = await db
      .select(bookingColumns)
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .innerJoin(stylists, eq(stylists.id, bookings.stylistId))
      .where(eq(bookings.customerId, user.id))
      .orderBy(asc(bookings.startsAt))
    return { bookings: rows.map(present) }
  })

  // Pay the deposit: the customer is sent to the payment provider's own page.
  app.post<{ Params: { id: string } }>('/api/bookings/:id/deposit', async (req) => {
    const user = await auth.requireUser(req)
    const id = parse(z.uuid(), req.params.id)
    const [booking] = await db
      .select({ ...bookingColumns, customerId: bookings.customerId })
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .innerJoin(stylists, eq(stylists.id, bookings.stylistId))
      .where(eq(bookings.id, id))
      .limit(1)
    if (!booking || booking.customerId !== user.id) throw new HttpError(404, 'no_booking', 'That booking could not be found.')
    if (booking.status !== 'booked') throw new HttpError(409, 'not_open', 'That booking is no longer open.')
    if (booking.depositPaidAt) throw new HttpError(409, 'paid', 'The deposit for this booking is already paid.')
    try {
      // The amount comes from the booking, never from the browser.
      const checkout = await payments.createCheckout({
        amountCents: booking.depositCents,
        reference: booking.id,
        description: `Deposit: ${booking.service}`,
        returnUrl: `${appSettings.url}/my-bookings?paid=${booking.id}`,
        cancelUrl: `${appSettings.url}/my-bookings`,
      })
      return { url: checkout.url }
    } catch (err) {
      if (err instanceof GatewayError && err.code === 'not_connected') {
        throw new HttpError(409, 'no_payments', 'Deposits cannot be paid online yet. Please pay at the salon.')
      }
      throw err
    }
  })

  app.post<{ Params: { id: string } }>('/api/bookings/:id/cancel', async (req) => {
    const user = await auth.requireUser(req)
    const id = parse(z.uuid(), req.params.id)
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1)
    const staff = user.role === 'owner' || user.role === 'staff'
    // Someone else's booking looks the same as one that does not exist.
    if (!booking || (!staff && booking.customerId !== user.id)) {
      throw new HttpError(404, 'no_booking', 'That booking could not be found.')
    }
    if (booking.status !== 'booked') throw new HttpError(409, 'not_open', 'That booking is no longer open.')
    if (!staff && booking.startsAt.getTime() - Date.now() <= CANCEL_HOURS * HOUR) {
      throw new HttpError(409, 'too_late', `Bookings can be cancelled up to ${CANCEL_HOURS} hours before. Please call the salon.`)
    }
    await db.update(bookings).set({ status: 'cancelled' }).where(eq(bookings.id, id))
    record('booking', `${staff ? 'The salon' : firstName(user.name)} cancelled the booking for ${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}`)
    return { ok: true }
  })
}

// The payment provider confirmed a deposit. This can arrive more than once, so it only ever marks a booking paid once.
payments.onPayment(async (payment) => {
  if (payment.status !== 'paid') return
  const [booking] = await db
    .update(bookings)
    .set({ depositPaidAt: new Date() })
    .where(and(eq(bookings.id, payment.reference), isNull(bookings.depositPaidAt)))
    .returning({ startsAt: bookings.startsAt })
  if (booking) record('payment', `Deposit paid for the booking on ${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}`)
})

export async function ownerRoutes(app: FastifyInstance) {
  app.get('/api/owner/bookings', async (req) => {
    await auth.requireRole(req, 'owner', 'staff')
    const { date } = parse(z.object({ date: z.iso.date().optional() }), req.query)
    const [dayStart, dayEnd] = dayRange(date ?? toIsoDate(new Date()))
    const rows = await db
      .select({
        ...bookingColumns,
        // A customer who has not given their name yet has an empty one.
        customerName: sql<string | null>`nullif(${authUsers.name}, '')`,
        customerPhone: authUsers.phoneNumber,
      })
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .innerJoin(stylists, eq(stylists.id, bookings.stylistId))
      .innerJoin(authUsers, eq(authUsers.id, bookings.customerId))
      .where(and(gte(bookings.startsAt, dayStart), lt(bookings.startsAt, dayEnd)))
      .orderBy(asc(bookings.startsAt))
    return { bookings: rows.map(present) satisfies OwnerBooking[] }
  })

  app.get('/api/owner/summary', async (req) => {
    await auth.requireRole(req, 'owner', 'staff')
    const [dayStart, dayEnd] = dayRange(toIsoDate(new Date()))
    const [row] = await db
      .select({
        today: sql<number>`count(*) filter (where ${bookings.startsAt} >= ${dayStart} and ${bookings.startsAt} < ${dayEnd} and ${bookings.status} <> 'cancelled')::int`,
        upcoming: sql<number>`count(*) filter (where ${bookings.startsAt} > now() and ${bookings.status} = 'booked')::int`,
        weekValueCents: sql<number>`coalesce(sum(${bookings.priceCents}) filter (where ${bookings.createdAt} > now() - interval '7 days' and ${bookings.status} <> 'cancelled'), 0)::int`,
      })
      .from(bookings)
    return row satisfies OwnerSummary | undefined
  })

  // Remind a customer of their appointment by SMS.
  app.post<{ Params: { id: string } }>('/api/owner/bookings/:id/remind', async (req) => {
    await auth.requireRole(req, 'owner', 'staff')
    const id = parse(z.uuid(), req.params.id)
    const [booking] = await db
      .select({ status: bookings.status, startsAt: bookings.startsAt, service: services.name, stylist: stylists.name, phone: authUsers.phoneNumber })
      .from(bookings)
      .innerJoin(services, eq(services.id, bookings.serviceId))
      .innerJoin(stylists, eq(stylists.id, bookings.stylistId))
      .innerJoin(authUsers, eq(authUsers.id, bookings.customerId))
      .where(eq(bookings.id, id))
      .limit(1)
    if (!booking) throw new HttpError(404, 'no_booking', 'That booking could not be found.')
    if (booking.status !== 'booked') throw new HttpError(409, 'not_open', 'That booking is no longer open.')
    if (!booking.phone) throw new HttpError(409, 'no_phone', 'This customer has no phone number to text.')
    try {
      await sms.send({
        to: booking.phone,
        text: `Reminder: ${booking.service} with ${booking.stylist} on ${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}. Change or cancel: ${appSettings.url}/my-bookings`,
      })
    } catch (err) {
      // The platform says why it would not send: the customer opted out, or today's limit is reached.
      if (err instanceof GatewayError && err.status < 500) throw new HttpError(409, err.code, err.message)
      throw err
    }
    return { ok: true }
  })

  app.post<{ Params: { id: string } }>('/api/owner/bookings/:id/status', async (req) => {
    await auth.requireRole(req, 'owner', 'staff')
    const id = parse(z.uuid(), req.params.id)
    const { status } = parse(bookingStatusChange, req.body)
    const [row] = await db
      .update(bookings)
      .set({ status })
      .where(and(eq(bookings.id, id), eq(bookings.status, 'booked')))
      .returning({ id: bookings.id })
    if (!row) throw new HttpError(409, 'not_open', 'That booking is no longer open.')
    return { ok: true }
  })
}
