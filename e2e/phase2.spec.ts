import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 2: the salon app passes all nine gates, runs as a pod on the local cluster,
 * and a booking can be made after signing in with a code read from the message log.
 * A second app cannot reach the first app's pod or database.
 */

const repo = new URL('..', import.meta.url).pathname
const APP = 'examples/salon'
const SALON = 'salon'
const OTHER = 'corner-shop'
const SALON_URL = `https://${SALON}.preview.apps.localhost`
const OWNER_PHONE = '+27820000001'
// A different customer on every run, so earlier runs' sign-in codes never count against this one.
const CUSTOMER_PHONE = `+2782${String(Date.now()).slice(-7)}`

const kubectl = (...args: string[]) =>
  execFileSync('kubectl', ['--context', 'k3d-bmslab', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

/** Run an operator command in the API pod and read its JSON answer. */
function ops<T>(args: string[], input?: Buffer): T {
  const out = execFileSync(
    'kubectl',
    ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', ...(input ? ['-i'] : []), 'deployment/api', '--', 'node', 'api/ops.cjs', ...args],
    { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  return JSON.parse(out) as T
}

/** Run a line of JavaScript inside an app's Test pod and return what it prints. */
const inPod = (appId: string, script: string) =>
  kubectl('-n', `app-${appId}`, 'exec', 'deployment/test', '--', 'node', '-e', script).trim()

/** The newest SMS the app sent to a number, as the message log has it. */
function lastSmsTo(phone: string): string {
  const messages = ops<{ channel: string; to: string; body: string }[]>(['app:messages', SALON, '--limit', '50'])
  const message = messages.find((m) => m.channel === 'sms' && m.to === phone)
  if (!message) throw new Error(`The message log has no SMS to ${phone}`)
  return message.body
}

const bundle = () => execFileSync('tar', ['-czf', '-', '-C', `${APP}/.bundle`, '.'], { cwd: repo, maxBuffer: 64 * 1024 * 1024 })

let salonId = ''
let otherId = ''
// A Test version is private. The checks open it the way a tester would: with its test link.
let salonLink = ''

test.describe.configure({ mode: 'serial' })

test.beforeAll(() => {
  // Start clean, so the check does not lean on anything an earlier run left behind.
  ops(['app:delete', SALON])
  ops(['app:delete', OTHER])
})

test.afterAll(() => {
  // The salon stays up to look at; the second app was only there to be kept out.
  ops(['app:delete', OTHER])
})

test('the salon app passes all nine gates', () => {
  test.setTimeout(15 * 60_000)
  execFileSync('pnpm', ['sync-app', APP], { cwd: repo, stdio: 'inherit' })
  const run = spawnSync('./scripts/gates.sh', [APP], { cwd: repo, encoding: 'utf8' })
  expect(run.stdout + run.stderr).toContain('All nine gates passed.')

  const report = JSON.parse(readFileSync(`${repo}${APP}/.gates/report.json`, 'utf8')) as {
    ok: boolean
    gates: { name: string; ok: boolean }[]
  }
  expect(report.ok).toBe(true)
  expect(report.gates.map((g) => [g.name, g.ok])).toEqual([
    ['Code check', true],
    ['Lint and UI rules', true],
    ['Dependencies', true],
    ['Password scan', true],
    ['Data protection', true],
    ['Manifest', true],
    ['Tests', true],
    ['Build', true],
    ['Start-up check', true],
  ])
})

test('it runs as a pod on the local cluster', async ({ request }) => {
  test.setTimeout(10 * 60_000)
  salonId = ops<{ id: string }>(['app:create', SALON, '--name', "Lerato's Hair Studio", '--owner', OWNER_PHONE]).id
  const deployed = ops<{ version: number; url: string; migration: unknown[] }>(['app:deploy', SALON], bundle())
  expect(deployed).toMatchObject({ version: 1, url: SALON_URL })
  expect(deployed.migration.length).toBeGreaterThan(0)

  // The same bundle again becomes version 2, and its schema needs no change.
  expect(ops(['app:deploy', SALON], bundle())).toMatchObject({ version: 2, migration: [] })

  const pod = JSON.parse(kubectl('-n', `app-${salonId}`, 'get', 'pods', '-l', 'app=test', '-o', 'json')).items[0]
  expect(pod.status.phase).toBe('Running')
  expect(pod.spec.runtimeClassName).toBe('sandboxed')
  expect(pod.spec.containers[0].securityContext).toMatchObject({ readOnlyRootFilesystem: true, allowPrivilegeEscalation: false })

  // Through the edge, over HTTPS: the API reaches its own database, and the web app is served.
  // Without the test link the edge serves nobody; with it, the visitor's browser keeps a cookie.
  expect((await request.get(`${SALON_URL}/api/health`)).status()).toBe(403)
  salonLink = ops<{ testLink: string }>(['app:test-link', SALON]).testLink
  expect((await request.get(salonLink)).ok()).toBe(true)
  expect(await (await request.get(`${SALON_URL}/api/health`)).json()).toEqual({ ok: true })
  expect(await (await request.get(SALON_URL)).text()).toContain('<div id="root">')
})

test('the app keeps files in its own bucket, through the gateway', () => {
  const script = `
    const call = (method, path, body) => fetch(process.env.GATEWAY_URL + path, {
      method, body, headers: { authorization: 'Bearer ' + process.env.GATEWAY_TOKEN, 'content-type': 'text/plain' },
    });
    (async () => {
      const put = await call('PUT', '/v1/storage/notes/hello.txt', 'Sawubona');
      const got = await call('GET', '/v1/storage/notes/hello.txt');
      const text = await got.text();
      const list = await (await call('GET', '/v1/storage?prefix=notes/')).json();
      const del = await call('DELETE', '/v1/storage/notes/hello.txt');
      const gone = await call('GET', '/v1/storage/notes/hello.txt');
      const escape = await call('GET', '/v1/storage/..%2F..%2Fsecrets');
      console.log(JSON.stringify([put.status, text, got.headers.get('content-type'), list.objects.map((o) => o.key), del.status, gone.status, escape.status]));
    })()`
  expect(JSON.parse(inPod(salonId, script))).toEqual([204, 'Sawubona', 'text/plain', ['notes/hello.txt'], 204, 404, 400])
})

/** Type a phone number, then the code the app texted to it, as read from the message log. */
async function signInWithCode(page: Page, phone: string) {
  await page.getByLabel('Mobile number').fill(`0${phone.slice(3)}`)
  await page.getByRole('button', { name: 'Send code' }).click()
  await expect(page.getByRole('heading', { name: 'Check your phone' })).toBeVisible()
  const sms = lastSmsTo(phone)
  expect(sms).toMatch(/^Lerato's Hair Studio: Your sign-in code is \d{6}\./)
  await page.getByRole('textbox', { name: 'Digit 1 of 6' }).pressSequentially(/\d{6}/.exec(sms)![0])
}

test('a customer signs in with a code from the message log and makes a booking', async ({ page }) => {
  test.setTimeout(3 * 60_000)
  await page.goto(salonLink)
  await page.getByRole('link', { name: 'Book now' }).first().click()

  // Step 1: the service.
  await page.getByRole('radio', { name: /Cut and style/ }).check()
  await page.getByRole('button', { name: 'Continue' }).click()

  // Step 2: the stylist, then the first free time.
  await page.getByRole('radio', { name: 'Zanele' }).check()
  // Late in the day today has no times left, so book on the next day the salon is open.
  await page.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(1).click()
  const time = page.getByRole('radiogroup', { name: 'Time' }).getByRole('radio', { disabled: false }).first()
  const bookedTime = (await time.textContent())!.trim()
  await time.click()
  await page.getByRole('button', { name: 'Continue' }).click()

  // Booking needs a sign-in: phone number, then the code sent by SMS, then a name on the first visit.
  await signInWithCode(page, CUSTOMER_PHONE)
  await page.getByLabel('Your name').fill('Thandi Mokoena')
  await page.getByRole('button', { name: 'Continue' }).click()

  // Back in the booking, with the choices kept.
  await expect(page.getByText('Cut and style').first()).toBeVisible()
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByRole('heading', { name: "You're booked" })).toBeVisible()

  // The confirmation text reached the message log, and the booking is on the customer's list.
  expect(lastSmsTo(CUSTOMER_PHONE)).toContain(`You're booked: Cut and style with Zanele`)
  expect(lastSmsTo(CUSTOMER_PHONE)).toContain(`at ${bookedTime}`)
  await page.getByRole('link', { name: 'My bookings' }).first().click()
  await expect(page.getByText('Cut and style with Zanele')).toBeVisible()
  await expect(page.getByText(`at ${bookedTime}`)).toBeVisible()
})

test('the owner signs in and sees the booking', async ({ page }) => {
  test.setTimeout(2 * 60_000)
  // Bookings are listed by day, so find the day the customer booked from the confirmation text.
  const [, day, month, year] = /on (\d{2})\/(\d{2})\/(\d{4})/.exec(lastSmsTo(CUSTOMER_PHONE))!

  await page.goto(salonLink)
  await page.goto(`${SALON_URL}/sign-in?next=/owner`)
  await signInWithCode(page, OWNER_PHONE)
  await page.getByLabel('Your name').fill('Lerato Mokoena')
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await page.getByLabel('Day').fill(`${day}/${month}/${year}`)
  await page.getByLabel('Day').blur()
  const row = page.getByRole('row', { name: /Thandi Mokoena/ })
  await expect(row).toContainText('Cut and style')
  await expect(row).toContainText('Zanele')
  await expect(row).toContainText('Booked')
})

test('a customer cannot open the owner pages', async ({ page, request }) => {
  await request.get(salonLink)
  expect((await request.get(`${SALON_URL}/api/owner/bookings`)).status()).toBe(401)
  await page.goto(salonLink)
  await page.goto(`${SALON_URL}/owner`)
  await expect(page).toHaveURL(/\/sign-in\?next=/)
})

test("a second app cannot reach the first app's pod or database", () => {
  test.setTimeout(10 * 60_000)
  otherId = ops<{ id: string }>(['app:create', OTHER, '--name', 'Corner Shop']).id
  ops(['app:deploy', OTHER], bundle())

  const reach = (url: string) =>
    `fetch('${url}', { signal: AbortSignal.timeout(4000) }).then((r) => console.log('reached', r.status), () => console.log('blocked'))`
  const connect = (host: string, port: number) =>
    `const s = require('net').connect(${port}, '${host}'); s.setTimeout(4000); s.on('connect', () => { console.log('connected'); s.destroy() }); s.on('timeout', () => { console.log('blocked'); s.destroy() }); s.on('error', () => console.log('blocked'))`

  // What the second app is allowed: the gateway and PgBouncer.
  expect(inPod(otherId, reach('http://gateway.bmslab.svc.cluster.local:3002/healthz'))).toBe('reached 200')
  expect(inPod(otherId, connect('pgbouncer.bmslab.svc.cluster.local', 6432))).toBe('connected')

  // The first app's pod: by its Service name and by its own address.
  const salonPodIp = kubectl('-n', `app-${salonId}`, 'get', 'pods', '-l', 'app=test', '-o', 'jsonpath={.items[0].status.podIP}')
  expect(inPod(otherId, reach(`http://test.app-${salonId}.svc.cluster.local:8080/healthz`))).toBe('blocked')
  expect(inPod(otherId, reach(`http://${salonPodIp}:8080/healthz`))).toBe('blocked')

  // The platform's own services it has no business with.
  expect(inPod(otherId, connect('postgres.bmslab.svc.cluster.local', 5432))).toBe('blocked')
  expect(inPod(otherId, connect('garage.bmslab.svc.cluster.local', 3900))).toBe('blocked')
  expect(inPod(otherId, reach('http://api.bmslab.svc.cluster.local:3001/api/healthz'))).toBe('blocked')
  expect(inPod(otherId, reach('https://example.com'))).toBe('blocked')

  // The first app's database: the second app's own login works on its own database and is refused on the other.
  const login = new URL(inPod(otherId, 'console.log(process.env.DATABASE_URL)'))
  login.hostname = 'pgbouncer'
  const count = (database: string) => {
    login.pathname = `/${database}`
    return spawnSync(
      'kubectl',
      ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', 'postgres-0', '--', 'psql', login.toString(), '-tAc', 'select count(*) from bookings'],
      { encoding: 'utf8' },
    )
  }
  expect(count(`app_${otherId}_test`).status).toBe(0)
  const refused = count(`app_${salonId}_test`)
  expect(refused.status).not.toBe(0)
  expect(refused.stderr).toMatch(/permission denied for database/)

  // And its token is no use for the first app's bundle or files: the gateway only ever serves the caller's own.
  const stolen = inPod(
    otherId,
    `fetch(process.env.GATEWAY_URL + '/v1/storage?prefix=', { headers: { authorization: 'Bearer ' + process.env.GATEWAY_TOKEN.slice(0, -1) + 'x' } }).then((r) => console.log(r.status))`,
  )
  expect(stolen).toBe('401')
})
