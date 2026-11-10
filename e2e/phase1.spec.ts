import { expect, test } from '@playwright/test'

test('the studio loads over HTTPS', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('the health route reads Postgres through PgBouncer and round-trips an object in Garage', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  expect(await res.json()).toMatchObject({ ok: true, postgres: { ok: true }, storage: { ok: true } })
})
