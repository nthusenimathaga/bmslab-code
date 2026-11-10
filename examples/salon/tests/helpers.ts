import { sentMessages, testApp } from '@platform/sdk/testing'
import { expect } from 'vitest'
import routes from '../apps/server/src/index'

export const OWNER_PHONE = '+27820000001'

export type Person = Awaited<ReturnType<typeof testApp>>

/** A visitor who has not signed in. */
export const visitor = () => testApp(routes)

/** The newest message the app sent to a phone number or email address. */
export async function lastMessageTo(to: string) {
  const message = (await sentMessages()).filter((m) => m.to === to).at(-1)
  if (!message) throw new Error(`Nothing was sent to ${to}`)
  return message
}

export const codeIn = (text: string) => /\b(\d{6})\b/.exec(text)![1]!

/** Sign in the way a customer does: ask for a code by SMS, then enter it. */
export async function signIn(phone: string, name = 'Thandi Mokoena'): Promise<Person> {
  const person = await visitor()
  expect((await person.post('/api/auth/sms/start', { phone })).status).toBe(204)
  const { text } = await lastMessageTo(phone)
  const res = await person.post('/api/auth/sms/verify', { phone, code: codeIn(text), name })
  expect(res.status).toBe(200)
  return person
}

/** A weekday (Tuesday to Friday) at least `daysAhead` days from now, as YYYY-MM-DD. */
export function comingWeekday(daysAhead = 3): string {
  const day = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000)
  while (day.getUTCDay() < 2 || day.getUTCDay() > 5) day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

/** The first service and one stylist, picked by name. */
export async function pick(person: Person, stylistName: string) {
  const { body: s } = await person.get<{ services: { id: string; name: string; priceCents: number }[] }>('/api/services')
  const { body: t } = await person.get<{ stylists: { id: string; name: string }[] }>('/api/stylists')
  return { service: s.services[0]!, stylist: t.stylists.find((x) => x.name === stylistName)! }
}
