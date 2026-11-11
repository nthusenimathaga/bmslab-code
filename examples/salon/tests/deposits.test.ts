import type { Booking, OwnerBooking } from '@app/shared'
import { checkouts } from '@bmslab/sdk/testing'
import { expect, test, vi } from 'vitest'

// The platform tells the app who its owner is; here the test does.
vi.hoisted(() => {
  process.env.OWNERS = '+27820000001'
})

import { OWNER_PHONE, comingWeekday, lastMessageTo, pick, signIn } from './helpers'

async function book(phone: string, time: string) {
  const customer = await signIn(phone)
  const { service, stylist } = await pick(customer, 'Lerato')
  const date = comingWeekday(10)
  const res = await customer.post<{ booking: Booking }>('/api/bookings', { serviceId: service.id, stylistId: stylist.id, date, time })
  expect(res.status).toBe(201)
  return { customer, booking: res.body.booking, date }
}

test('a booking asks for a deposit of a quarter of the price, and it starts unpaid', async () => {
  const { booking } = await book('+27821120001', '09:00')
  expect(booking).toMatchObject({ priceCents: 28000, depositCents: 7000, depositPaid: false })
})

test('the deposit counts as paid only when the platform says the provider confirmed it', async () => {
  const { customer, booking } = await book('+27821120002', '10:00')

  const pay = await customer.post<{ url: string }>(`/api/bookings/${booking.id}/deposit`)
  expect(pay.status).toBe(200)
  const checkout = (await checkouts()).find((c) => c.reference === booking.id)!
  // The amount is the booking's own, worked out on the server.
  expect(checkout).toMatchObject({ amountCents: 7000, description: 'Deposit: Wash and blow-dry' })
  expect(pay.body.url).toContain(checkout.id)

  // Coming back from the payment page changes nothing by itself.
  const before = await customer.get<{ bookings: Booking[] }>('/api/bookings/mine')
  expect(before.body.bookings.find((b) => b.id === booking.id)!.depositPaid).toBe(false)

  expect((await customer.paymentEvent(checkout)).status).toBe(200)
  const after = await customer.get<{ bookings: Booking[] }>('/api/bookings/mine')
  expect(after.body.bookings.find((b) => b.id === booking.id)!.depositPaid).toBe(true)

  // The same notification a second time is taken and changes nothing.
  expect((await customer.paymentEvent(checkout)).status).toBe(200)
  expect((await customer.post(`/api/bookings/${booking.id}/deposit`)).status).toBe(409)
})

test('a payment event that the platform did not sign is refused', async () => {
  const { customer, booking } = await book('+27821120003', '11:00')
  const forged = await customer.post('/api/_platform/events', { type: 'payment', id: 'x', reference: booking.id, amountCents: 7000, status: 'paid', payer: null, at: new Date().toISOString() })
  expect(forged.status).toBe(401)
  const mine = await customer.get<{ bookings: Booking[] }>('/api/bookings/mine')
  expect(mine.body.bookings.find((b) => b.id === booking.id)!.depositPaid).toBe(false)
})

test('nobody can start a deposit for someone else’s booking', async () => {
  const { booking } = await book('+27821120004', '12:00')
  const other = await signIn('+27821120005', 'Someone Else')
  expect((await other.post(`/api/bookings/${booking.id}/deposit`)).status).toBe(404)
})

test('the owner reminds a customer of their appointment by SMS', async () => {
  const phone = '+27821120006'
  const { booking, date } = await book(phone, '13:00')
  const owner = await signIn(OWNER_PHONE, 'Lerato Mokoena')
  const day = await owner.get<{ bookings: OwnerBooking[] }>(`/api/owner/bookings?date=${date}`)
  expect(day.body.bookings.find((b) => b.id === booking.id)).toMatchObject({ depositPaid: false, depositCents: 7000 })

  expect((await owner.post(`/api/owner/bookings/${booking.id}/remind`)).status).toBe(200)
  expect((await lastMessageTo(phone)).text).toContain('Reminder: Wash and blow-dry with Lerato')

  // A customer cannot send reminders.
  const customer = await signIn('+27821120007', 'Not Staff')
  expect((await customer.post(`/api/owner/bookings/${booking.id}/remind`)).status).toBe(403)
})
