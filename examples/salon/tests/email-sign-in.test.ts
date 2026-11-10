import type { User } from '@app/shared'
import { expect, test } from 'vitest'
import { codeIn, lastMessageTo, visitor } from './helpers'

test('someone can sign up and sign in with email and password, and reset a forgotten password', async () => {
  const email = 'naledi@example.com'
  const person = await visitor()

  const created = await person.post<{ user: User }>('/api/auth/email/sign-up', {
    email: 'Naledi@Example.com',
    password: 'correct horse',
    name: 'Naledi Dube',
  })
  expect(created.status).toBe(200)
  expect(created.body.user).toMatchObject({ email, role: 'customer' })
  expect((await person.get<{ user: User }>('/api/auth/me')).body.user.email).toBe(email)

  expect((await person.post('/api/auth/sign-out')).status).toBe(204)
  expect((await person.get<{ user: User | null }>('/api/auth/me')).body.user).toBeNull()

  // The same email cannot sign up twice, and a wrong password is refused.
  const again = await visitor()
  expect((await again.post('/api/auth/email/sign-up', { email, password: 'another one', name: 'N' })).status).toBe(409)
  expect((await again.post('/api/auth/email/sign-in', { email, password: 'wrong password' })).status).toBe(401)
  expect((await again.post('/api/auth/email/sign-in', { email, password: 'correct horse' })).status).toBe(200)

  // Forgot password: a code arrives by email and sets a new password.
  const forgetful = await visitor()
  expect((await forgetful.post('/api/auth/email/forgot', { email })).status).toBe(204)
  const mail = await lastMessageTo(email)
  expect(mail.subject).toBe('Your password reset code')
  const reset = await forgetful.post('/api/auth/email/reset', { email, code: codeIn(mail.text), password: 'brand new pass' })
  expect(reset.status).toBe(200)
  expect((await again.post('/api/auth/email/sign-in', { email, password: 'correct horse' })).status).toBe(401)
  expect((await again.post('/api/auth/email/sign-in', { email, password: 'brand new pass' })).status).toBe(200)

  // Asking about an address with no account looks the same and sends nothing.
  expect((await forgetful.post('/api/auth/email/forgot', { email: 'nobody@example.com' })).status).toBe(204)
})
