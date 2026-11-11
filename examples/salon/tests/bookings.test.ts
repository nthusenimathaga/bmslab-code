import type { Booking, OwnerBooking, Slot } from '@app/shared'
import { expect, test, vi } from 'vitest'

// The platform tells the app who its owner is; here the test does.
vi.hoisted(() => {
  process.env.OWNERS = '+27820000001'
})

import { OWNER_PHONE, codeIn, comingWeekday, lastMessageTo, pick, signIn, visitor, whoIs } from './helpers'

test('the app starts and reaches its database', async () => {
  const res = await (await visitor()).get('/api/health')
  expect(res).toEqual({ status: 200, body: { ok: true } })
})

test('anyone can see services, stylists and free times without signing in', async () => {
  const guest = await visitor()
  const { service, stylist } = await pick(guest, 'Lerato')
  expect(service).toMatchObject({ name: 'Wash and blow-dry', priceCents: 28000 })
  const res = await guest.get<{ slots: Slot[] }>(
    `/api/availability?date=${comingWeekday()}&serviceId=${service.id}&stylistId=${stylist.id}`,
  )
  expect(res.status).toBe(200)
  expect(res.body.slots[0]).toEqual({ time: '08:00', available: true })
})

test('booking needs a sign-in', async () => {
  const guest = await visitor()
  const { service, stylist } = await pick(guest, 'Lerato')
  const res = await guest.post('/api/bookings', { serviceId: service.id, stylistId: stylist.id, date: comingWeekday(), time: '10:00' })
  expect(res.status).toBe(401)
})

test('a customer signs in with an SMS code, books, and gets a confirmation text', async () => {
  const phone = '+27821110001'
  const customer = await signIn(phone)
  expect((await lastMessageTo(phone)).text).toMatch(/^Lerato's Hair Studio: Your sign-in code is \d{6}\./)

  const { service, stylist } = await pick(customer, 'Zanele')
  const date = comingWeekday()
  const res = await customer.post<{ booking: Booking }>('/api/bookings', {
    serviceId: service.id,
    stylistId: stylist.id,
    date,
    time: '10:00',
  })
  expect(res.status).toBe(201)
  expect(res.body.booking).toMatchObject({ service: 'Wash and blow-dry', stylist: 'Zanele', status: 'booked', priceCents: 28000, canCancel: true })

  const confirmation = await lastMessageTo(phone)
  expect(confirmation.text).toContain("You're booked: Wash and blow-dry with Zanele")
  expect(confirmation.text).toContain('at 10:00')

  const mine = await customer.get<{ bookings: Booking[] }>('/api/bookings/mine')
  expect(mine.body.bookings.map((b) => b.id)).toContain(res.body.booking.id)

  // The time is gone for everyone else, and so is the half hour after it.
  const slots = await customer.get<{ slots: Slot[] }>(
    `/api/availability?date=${date}&serviceId=${service.id}&stylistId=${stylist.id}`,
  )
  const at = (time: string) => slots.body.slots.find((s) => s.time === time)
  expect(at('10:00')?.available).toBe(false)
  expect(at('10:30')?.available).toBe(false)
  expect(at('09:30')?.available).toBe(false)
  expect(at('11:00')?.available).toBe(true)
})

test('two people cannot book the same stylist at the same time', async () => {
  const first = await signIn('+27821110002')
  const second = await signIn('+27821110003')
  const { service, stylist } = await pick(first, 'Thandi')
  const request = { serviceId: service.id, stylistId: stylist.id, date: comingWeekday(), time: '14:00' }

  const results = await Promise.all([first.post('/api/bookings', request), second.post('/api/bookings', request)])
  expect(results.map((r) => r.status).sort()).toEqual([201, 409])
})

test('the salon cannot be booked when it is closed or in the past', async () => {
  const customer = await signIn('+27821110004')
  const { service, stylist } = await pick(customer, 'Lerato')
  const book = (date: string, time: string) =>
    customer.post<{ code: string }>('/api/bookings', { serviceId: service.id, stylistId: stylist.id, date, time })

  expect((await book(comingWeekday(), '19:00')).body.code).toBe('closed')
  expect((await book('2020-01-07', '10:00')).body.code).toBe('past')
})

test('a customer can cancel their own booking but not someone else’s', async () => {
  const customer = await signIn('+27821110005')
  const stranger = await signIn('+27821110006')
  const { service, stylist } = await pick(customer, 'Lerato')
  const made = await customer.post<{ booking: Booking }>('/api/bookings', {
    serviceId: service.id,
    stylistId: stylist.id,
    date: comingWeekday(5),
    time: '09:00',
  })
  const id = made.body.booking.id

  expect((await stranger.post(`/api/bookings/${id}/cancel`)).status).toBe(404)
  expect((await customer.post(`/api/bookings/${id}/cancel`)).status).toBe(200)
  expect((await customer.post(`/api/bookings/${id}/cancel`)).status).toBe(409)

  const mine = await customer.get<{ bookings: Booking[] }>('/api/bookings/mine')
  expect(mine.body.bookings.find((b) => b.id === id)?.status).toBe('cancelled')
})

test('only the owner sees the day’s bookings', async () => {
  const customer = await signIn('+27821110007', 'Naledi Dube')
  const { service, stylist } = await pick(customer, 'Lerato')
  const date = comingWeekday(7)
  await customer.post('/api/bookings', { serviceId: service.id, stylistId: stylist.id, date, time: '11:00' })

  expect((await customer.get(`/api/owner/bookings?date=${date}`)).status).toBe(403)
  expect((await (await visitor()).get(`/api/owner/bookings?date=${date}`)).status).toBe(401)

  const owner = await signIn(OWNER_PHONE, 'Lerato Mokoena')
  const day = await owner.get<{ bookings: OwnerBooking[] }>(`/api/owner/bookings?date=${date}`)
  expect(day.status).toBe(200)
  expect(day.body.bookings).toContainEqual(
    expect.objectContaining({ customerName: 'Naledi Dube', customerPhone: '+27821110007', service: 'Wash and blow-dry' }),
  )

  const hers = day.body.bookings.find((b) => b.customerPhone === '+27821110007')!
  const done = await owner.post(`/api/owner/bookings/${hers.id}/status`, { status: 'completed' })
  expect(done.status).toBe(200)
  // A finished booking cannot be finished twice.
  expect((await owner.post(`/api/owner/bookings/${hers.id}/status`, { status: 'no_show' })).status).toBe(409)
})

/** Ask for a code like the sign-in page does, and get what is needed to try codes against it. */
async function askForCode(phone: string) {
  const person = await visitor()
  expect((await person.post('/api/auth/phone-number/send-otp', { phoneNumber: phone })).status).toBe(200)
  const code = codeIn((await lastMessageTo(phone)).text)
  const enter = (value: string) =>
    person.post<{ code: string }>('/api/auth/phone-number/verify', { phoneNumber: phone, code: value })
  return { code, wrong: code === '000000' ? '000001' : '000000', enter }
}

test('a wrong code is refused and a used code cannot be used again', async () => {
  const { code, wrong, enter } = await askForCode('+27821110008')
  expect((await enter(wrong)).body.code).toBe('INVALID_OTP')
  expect((await enter(code)).status).toBe(200)
  expect((await enter(code)).body.code).toBe('OTP_NOT_FOUND')
})

test('three wrong tries use a code up', async () => {
  const { code, wrong, enter } = await askForCode('+27821110009')
  for (let tries = 0; tries < 3; tries++) expect((await enter(wrong)).body.code).toBe('INVALID_OTP')
  expect(await enter(code)).toMatchObject({ status: 403, body: { code: 'TOO_MANY_ATTEMPTS' } })
})

test('a number that is not in the international form gets no code', async () => {
  const res = await (await visitor()).post<{ code: string }>('/api/auth/phone-number/send-otp', { phoneNumber: '0821110010' })
  expect(res).toMatchObject({ status: 400, body: { code: 'INVALID_PHONE_NUMBER' } })
})

test('the owner role comes from the platform, never from the browser', async () => {
  const customer = await signIn('+27821110011')
  expect(await whoIs(customer)).toMatchObject({ phone: '+27821110011', email: null, name: 'Thandi Mokoena', role: 'customer' })
  expect((await customer.post('/api/auth/update-user', { role: 'owner' })).status).toBe(400)
  expect((await whoIs(customer))?.role).toBe('customer')

  expect((await whoIs(await signIn(OWNER_PHONE)))?.role).toBe('owner')
})

test('a sign-in method the manifest does not list is off', async () => {
  const res = await (await visitor()).post('/api/auth/sign-in/social', { provider: 'google', callbackURL: '/' })
  expect(res.status).toBe(404)
})
