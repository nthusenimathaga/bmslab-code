import { expect, test, vi } from 'vitest'

// The platform tells the app who its owner is; here the test does.
vi.hoisted(() => {
  process.env.OWNERS = 'lerato@example.com'
})

import { linkIn, mailTo, visitor, whoIs, type Person } from './helpers'

const signInWith = (person: Person, email: string, password: string) =>
  person.post<{ code: string }>('/api/auth/sign-in/email', { email, password })

/** Sign up, then open the link in the mail that confirms the address. */
async function signUp(email: string, password: string, name: string) {
  const person = await visitor()
  const res = await person.post<{ token: null; user: object }>('/api/auth/sign-up/email', { email, password, name })
  expect(res.status).toBe(200)
  const confirm = linkIn((await mailTo(email.toLowerCase(), 'Confirm your email address')).text)
  return { person, res, confirm }
}

test('someone signs up with email, confirms the address, then signs in with the password', async () => {
  const email = 'naledi@example.com'
  const { person, res, confirm } = await signUp('Naledi@Example.com', 'correct horse', 'Naledi Dube')

  // Signing up starts no session, and the password does not work until the address is confirmed.
  expect(res.body.token).toBeNull()
  expect(await whoIs(person)).toBeNull()
  expect(await signInWith(person, email, 'correct horse')).toMatchObject({ status: 403, body: { code: 'EMAIL_NOT_VERIFIED' } })

  expect((await person.get(confirm)).status).toBe(302)
  expect((await signInWith(person, email, 'wrong password')).status).toBe(401)
  expect((await signInWith(person, email, 'correct horse')).status).toBe(200)
  expect(await whoIs(person)).toEqual({ id: expect.any(String), phone: null, email, name: 'Naledi Dube', role: 'customer' })

  expect((await person.post('/api/auth/sign-out')).status).toBe(200)
  expect(await whoIs(person)).toBeNull()

  // Signing up again with the same address answers as it did the first time and changes nothing.
  const again = await visitor()
  const repeat = await again.post<{ token: null; user: object }>('/api/auth/sign-up/email', {
    email,
    password: 'another one',
    name: 'Somebody Else',
  })
  expect(repeat.status).toBe(200)
  expect(repeat.body.token).toBeNull()
  expect(Object.keys(repeat.body.user)).toEqual(Object.keys(res.body.user))
  expect((await signInWith(again, email, 'another one')).status).toBe(401)
})

test('a forgotten password is reset through a link sent by email, which signs every device out', async () => {
  const email = 'zinhle@example.com'
  const { person, confirm } = await signUp(email, 'correct horse', 'Zinhle Khumalo')
  await person.get(confirm)
  expect((await signInWith(person, email, 'correct horse')).status).toBe(200)

  // Asking about an address with no account looks the same and sends nothing.
  const forgetful = await visitor()
  const asked = await forgetful.post('/api/auth/request-password-reset', { email, redirectTo: '/reset-password' })
  const stranger = await forgetful.post('/api/auth/request-password-reset', {
    email: 'nobody@example.com',
    redirectTo: '/reset-password',
  })
  expect(asked.status).toBe(200)
  expect(stranger).toEqual(asked)

  // The link leads to the app's own page with a token, which sets the new password.
  const link = linkIn((await mailTo(email, 'Reset your password')).text)
  const token = link.split('?')[0]!.split('/').at(-1)
  expect((await forgetful.get(link)).status).toBe(302)
  expect((await forgetful.post('/api/auth/reset-password', { token, newPassword: 'brand new pass' })).status).toBe(200)

  expect(await whoIs(person)).toBeNull()
  expect((await signInWith(forgetful, email, 'correct horse')).status).toBe(401)
  expect((await signInWith(forgetful, email, 'brand new pass')).status).toBe(200)
})

test('an owner who signs up with email gets the owner role, whatever the browser sends', async () => {
  const people = [
    { email: 'lerato@example.com', asks: 'customer', gets: 'owner' },
    { email: 'thabo@example.com', asks: 'owner', gets: 'customer' },
  ]
  for (const { email, asks, gets } of people) {
    const person = await visitor()
    await person.post('/api/auth/sign-up/email', { email, password: 'correct horse', name: 'Someone', role: asks })
    await person.get(linkIn((await mailTo(email, 'Confirm your email address')).text))
    expect((await signInWith(person, email, 'correct horse')).status).toBe(200)
    expect((await whoIs(person))?.role).toBe(gets)
  }
})

test('too many tries at a password are slowed down', async () => {
  const person = await visitor()
  const tries = []
  for (let i = 0; i < 4; i++) tries.push((await signInWith(person, 'nobody@example.com', 'guess number ' + i)).status)
  expect(tries).toEqual([401, 401, 401, 429])
})
