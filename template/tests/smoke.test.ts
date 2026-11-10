import { testApp } from '@platform/sdk/testing'
import { expect, test } from 'vitest'
import routes from '../apps/server/src/index'

test('the app starts and reaches its database', async () => {
  const app = await testApp(routes)
  const res = await app.get('/api/health')
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ ok: true })
  await app.close()
})
