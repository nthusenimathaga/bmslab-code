import { expect, test } from '@playwright/test'

test('the studio page loads over HTTPS and every backing service answers', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'BMS Lab' })).toBeVisible()
  await expect(page.getByTestId('api')).toHaveText('API: ok')
  await expect(page.getByTestId('database')).toHaveText('Database: ok')
  await expect(page.getByTestId('storage')).toHaveText('Storage: ok')
})

test('the health route reads Postgres through PgBouncer and round-trips an object in Garage', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  expect(await res.json()).toMatchObject({ ok: true, postgres: { ok: true }, storage: { ok: true } })
})
