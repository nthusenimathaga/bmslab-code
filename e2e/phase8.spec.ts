import { execFileSync, spawnSync } from 'node:child_process'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { totpCode } from '../packages/shared/src/totp'
import { SANDBOX, lastMail, newPage, ops, signIn } from './helpers'

/**
 * Phase 8: one operator creates an invite, reviews an app, takes it offline from a Safety
 * flag and adjusts credits, and every action is in the audit log. No database role can change
 * or delete an audit row.
 * Along the way: the admin console opens only with a second factor, first setup links to the
 * terms, an app cannot be published without its privacy notice, a member of the public reports
 * a problem from the "Nothing here yet" page, a suspended workspace cannot publish, and a
 * customer's request for a copy of their data, and then for its deletion, is carried out.
 *
 * Runs against the local cluster. No model is involved.
 */

const repo = new URL('..', import.meta.url).pathname
const APP = 'examples/salon'
const run = Date.now()
const tail = String(run).slice(-7)
const OPERATOR = `sipho+p8-${run}@example.co.za`
const OWNER = `naledi+p8-${run}@example.co.za`
const BUSINESS = `Naledi Hair ${tail}`
const SLUG = `salon-a${tail}`
const OWN_HOST = `${SLUG}.apps.localhost`
const LIVE_URL = `https://${OWN_HOST}`
const TEST_URL = `https://${SLUG}.preview.apps.localhost`
const CUSTOMER = `+2783${tail}`
const NODE = 'k3d-bmslab-server-0'
const MINUTE = 60_000

type Message = { channel: string; to: string; body: string; env: string }
type Check = { id: string; state: string; text: string }

let operator: Page
let owner: Page
let appId = ''
let inviteCode = ''
let testLink = ''
let customer: APIRequestContext
/** The owner's credits when they signed up: the month's allowance and what the invite gave. */
let credits = 0

const origin = (page: Page) => ({ origin: new URL(page.url()).origin })
const getJson = async <T>(page: Page, path: string) => (await (await page.request.get(`/api${path}`)).json()) as T
const messages = () => ops<Message[]>('app:messages', SLUG, '--limit', '200')
/** Run a statement on the platform database as a role, and give back what Postgres said. */
const asRole = (role: string, statement: string) => {
  const result = spawnSync('kubectl', ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', 'postgres-0', '--', 'psql', '-U', role, '-d', 'bms_platform', '-v', 'ON_ERROR_STOP=1', '-c', statement], { encoding: 'utf8' })
  return { ok: result.status === 0, said: result.stdout + result.stderr }
}

async function firstSetup(page: Page) {
  await page.getByLabel('What you do').selectOption('Hair and beauty')
  await page.getByLabel('Town or city').fill('Soshanguve')
  await page.getByLabel('Business phone').fill('82 555 0142')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'No apps yet' })).toBeVisible()
}

/** Sign someone in to the salon's Test version the way its pages do, reading the code from the message log. */
async function person(browser: Browser, phone: string, name: string): Promise<APIRequestContext> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, extraHTTPHeaders: { origin: TEST_URL } })
  await (await context.newPage()).goto(testLink)
  const api = context.request
  expect((await api.post(`${TEST_URL}/api/auth/phone-number/send-otp`, { data: { phoneNumber: phone } })).status()).toBe(200)
  const code = /code is (\d{6})/.exec(messages().find((m) => m.channel === 'sms' && m.to === phone)!.body)![1]!
  expect((await api.post(`${TEST_URL}/api/auth/phone-number/verify`, { data: { phoneNumber: phone, code } })).status()).toBe(200)
  expect((await api.patch(`${TEST_URL}/api/me`, { data: { name } })).status()).toBe(200)
  return api
}

/** A weekday at least a week from now, as YYYY-MM-DD: a day the salon is open with every time free. */
function bookingDay(): string {
  const day = new Date(Date.now() + 7 * 24 * 60 * MINUTE)
  while (day.getUTCDay() < 2 || day.getUTCDay() > 5) day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  test.setTimeout(4 * MINUTE)
  // The operator signs in like anyone else, and is then made one of the team on the server.
  operator = await newPage(browser)
  await operator.setViewportSize({ width: 1440, height: 900 })
  const invite = ops<{ code: string }>('invite:create', '--email', OPERATOR, '--business', 'BMS Lab')
  await signIn(operator, OPERATOR, invite.code)
  await firstSetup(operator)
  await operator.request.patch('/api/me', { headers: origin(operator), data: { name: 'Sipho Mokoena', phone: null } })
  expect(ops('operator:add', OPERATOR)).toEqual({ email: OPERATOR, operator: true })
})

test.afterAll(() => {
  ops('app:delete', SLUG)
})

test('the admin console opens only with a second factor', async ({ browser }) => {
  test.setTimeout(6 * MINUTE)
  // Being on the team is not enough: until the code is given, the console's routes refuse.
  const before = await operator.request.get('/api/admin/overview')
  expect(before.status()).toBe(403)
  expect(await before.json()).toMatchObject({ code: 'second_factor' })

  await operator.goto('/admin')
  await expect(operator).toHaveURL(/\/admin\/access$/)
  await expect(operator.getByRole('heading', { name: 'Set up your second factor' })).toBeVisible()
  await expect(operator.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
  const secret = (await operator.getByTestId('totp-secret').textContent())!
  expect(secret).toMatch(/^[A-Z2-7]{32}$/)

  // A code that is not the app's is refused.
  const right = totpCode(secret)
  await operator.getByRole('textbox', { name: 'Code' }).fill(right === '000000' ? '000001' : '000000')
  await operator.getByRole('button', { name: 'Open the admin console' }).click()
  await expect(operator.getByRole('alert')).toContainText('That code is not right')
  const used = totpCode(secret)
  await operator.getByRole('textbox', { name: 'Code' }).fill(used)
  await operator.getByRole('button', { name: 'Open the admin console' }).click()
  await expect(operator.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(operator.getByRole('navigation', { name: 'Admin' }).getByRole('link')).toHaveText([/Overview/, /Review/, /Workspaces/, /Invites/, /Builds/, /Help/, /Safety/, /Audit log/, /Back to the studio/])

  // The same code does not open a second browser, even while it is still showing: a code works once.
  const second = await newPage(browser)
  await signIn(second, OPERATOR)
  await expect(second.getByRole('heading', { name: 'No apps yet' })).toBeVisible()
  const replay = await second.request.post('/api/admin/access', { headers: origin(second), data: { code: used } })
  expect(replay.status()).toBe(400)
  await second.context().close()

  // The overview reads each server's figures from the metrics.
  await expect
    .poll(async () => (await getJson<{ nodes: { name: string; cpu: number | null; ready: boolean }[] | null }>(operator, '/admin/overview')).nodes?.find((n) => n.name === NODE && n.cpu !== null)?.ready, { timeout: 4 * MINUTE, intervals: [5000] })
    .toBe(true)
  await operator.reload()
  await expect(operator.getByRole('row', { name: new RegExp(NODE) })).toContainText('Studio, API')
})

test('the operator creates an invite, and the owner it is for signs up and reads the terms', async ({ browser }) => {
  test.setTimeout(4 * MINUTE)
  await operator.goto('/admin/invites')
  await operator.getByLabel('Owner’s email').fill(OWNER)
  await operator.getByLabel('Business name').fill(BUSINESS)
  await operator.getByLabel('Starting credits').fill('1,500')
  await operator.getByLabel('Expires after').selectOption('30')
  await operator.getByRole('button', { name: 'Create invite' }).click()
  await expect(operator.getByRole('status')).toContainText(`Invite emailed to ${OWNER}`)
  inviteCode = (await operator.getByTestId('invite-code').textContent())!
  expect(inviteCode).toMatch(/^BMS-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  await expect(operator.getByRole('row', { name: new RegExp(inviteCode) })).toContainText('Waiting')
  expect(lastMail(OWNER)?.body).toContain(inviteCode)

  owner = await newPage(browser)
  await owner.setViewportSize({ width: 1440, height: 900 })
  await signIn(owner, OWNER, inviteCode)
  // First setup links to what it asks people to accept, and anyone can read it.
  await expect(owner.getByRole('link', { name: 'terms', exact: true })).toHaveAttribute('href', '/terms#service')
  await expect(owner.getByRole('link', { name: 'operator agreement' })).toHaveAttribute('href', '/terms#operator')
  const terms = await newPage(browser)
  await terms.goto('/terms')
  for (const part of ['Terms of service', 'Acceptable use policy', 'Operator agreement']) await expect(terms.getByRole('heading', { name: part })).toBeVisible()
  await terms.context().close()
  await firstSetup(owner)
  await owner.request.patch('/api/me', { headers: origin(owner), data: { name: 'Naledi Dlamini', phone: null } })
  // Their starting credits came with the invite, on top of the month's allowance.
  credits = (await getJson<{ credits: number }>(owner, '/me')).credits
  const { entries } = await getJson<{ entries: { amount: number; reason: string }[] }>(owner, '/credits')
  expect(entries).toContainEqual(expect.objectContaining({ amount: 1500, reason: `Starting credits from invite ${inviteCode}` }))

  await operator.reload()
  await expect(operator.getByRole('row', { name: new RegExp(inviteCode) })).toContainText('Used')
})

test('the salon cannot be published without its privacy notice, and then waits for review', async () => {
  test.setTimeout(25 * MINUTE)
  execFileSync('pnpm', ['sync-app', APP], { cwd: repo, stdio: 'inherit' })
  const gates = spawnSync('./scripts/gates.sh', [APP], { cwd: repo, encoding: 'utf8' })
  expect(gates.stdout + gates.stderr).toContain('All nine gates passed.')

  appId = ops<{ id: string }>('app:create', SLUG, '--name', 'Naledi Bookings', '--workspace', OWNER).id
  const bundle = execFileSync('tar', ['-czf', '-', '-C', `${APP}/.bundle`, '.'], { cwd: repo, maxBuffer: 64 * 1024 * 1024 })
  const deployed = spawnSync('kubectl', ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', '-i', 'deployment/api', '--', 'node', 'api/ops.cjs', 'app:deploy', SLUG], { input: bundle, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  expect(JSON.parse(deployed.stdout)).toMatchObject({ version: 1 })
  testLink = ops<{ testLink: string }>('app:test-link', SLUG).testLink
  const keys = await owner.request.put(`/api/apps/${appId}/dashboard/payments/keys?env=live`, { headers: origin(owner), data: SANDBOX })
  expect(keys.status()).toBe(200)

  // Publish's checklist asks for the privacy notice, and a publish without it is refused.
  const blocked = await getJson<{ canPublish: boolean; checks: Check[] }>(owner, `/apps/${appId}/publish`)
  expect(blocked.checks.find((c) => c.id === 'privacy')).toMatchObject({ state: 'block' })
  expect((await owner.request.post(`/api/apps/${appId}/publish`, { headers: origin(owner), data: { understood: true } })).status()).toBe(409)

  // Settings holds a first draft, written from what the app does. The owner reads it and saves it.
  await owner.goto(`/apps/${appId}?view=dashboard&section=settings`)
  const panel = owner.getByRole('region', { name: 'Dashboard' })
  const notice = panel.getByRole('textbox', { name: 'Privacy notice' })
  await expect(notice).toHaveValue(new RegExp(`${BUSINESS}, Soshanguve\\. You can reach us on 082 555 0142\\.`))
  await expect(notice).toHaveValue(/Card payments are taken by PayFast/)
  await expect(panel.getByText('Not saved yet')).toBeVisible()
  await notice.fill(`${await notice.inputValue()}\n\nWe keep booking records for five years.`)
  await panel.getByRole('button', { name: 'Save notice' }).click()
  await expect(panel.getByText('Saved. Your app shows it now.')).toBeVisible()

  // Now it can be published. It is a first publish, so a person looks first.
  const ready = await getJson<{ canPublish: boolean; checks: Check[] }>(owner, `/apps/${appId}/publish`)
  expect(ready.checks.find((c) => c.id === 'privacy')).toMatchObject({ state: 'pass', text: 'Privacy notice in place' })
  expect(ready.canPublish).toBe(true)
  const published = await owner.request.post(`/api/apps/${appId}/publish`, { headers: origin(owner), data: { understood: true } })
  expect(await published.json()).toMatchObject({ status: 'review', version: 1 })
})

test('the operator reviews the app, and it goes live', async ({ request }) => {
  test.setTimeout(12 * MINUTE)
  await operator.goto('/admin')
  await expect(operator.getByTestId('kpi-Awaiting review')).not.toHaveText('0')
  await operator.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: /Review/ }).click()
  await operator.getByRole('list', { name: 'Queue' }).getByRole('button', { name: /Naledi Bookings/ }).click()
  const details = operator.getByRole('region', { name: 'Details' })
  await expect(details).toContainText(`${OWN_HOST} · version 1 · First publish`)
  await expect(details).toContainText('Privacy notice in place')
  for (const tick of ['Legal in South Africa', 'Messaging has consent', 'Business details shown', 'Matches approved plan']) await details.getByRole('checkbox', { name: tick }).check()
  await details.getByRole('button', { name: 'Approve' }).click()
  await expect(operator.getByRole('list', { name: 'Queue' }).getByRole('button', { name: /Naledi Bookings/ })).toHaveCount(0)

  await expect.poll(async () => (await getJson<{ release: { status: string } }>(owner, `/apps/${appId}/release`)).release.status, { timeout: 8 * MINUTE, intervals: [3000] }).toBe('live')
  const page = await request.get(LIVE_URL)
  expect(page.status()).toBe(200)
  expect(await page.text()).toContain('<div id="root">')
})

test('a member of the public reports a problem, and the operator takes the app offline from the flag', async ({ browser, request }) => {
  test.setTimeout(8 * MINUTE)
  // An address no app answers says so, and offers a way to report a problem.
  const visitor = await newPage(browser)
  await visitor.goto(`https://nobody-${tail}.apps.localhost/`)
  await expect(visitor.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible()
  await visitor.getByRole('link', { name: 'Report a problem' }).click()
  await expect(visitor.getByRole('heading', { name: 'Report a problem' })).toBeVisible()
  await expect(visitor.getByLabel('Address of the app')).toHaveValue(`nobody-${tail}.apps.localhost`)
  // They report the salon instead.
  await visitor.getByLabel('Address of the app').fill(LIVE_URL)
  await visitor.getByLabel('What is wrong').fill('This site keeps sending me reminders for a booking I never made.')
  await visitor.getByLabel(/Your email or phone number/).fill('thabo@example.co.za')
  await visitor.getByRole('button', { name: 'Send report' }).click()
  await expect(visitor.getByRole('status')).toContainText('A person at BMS Lab will look at your report')
  await visitor.context().close()

  // It arrives in the console as a Safety flag on the app that answers that address.
  await operator.goto('/admin/safety')
  await operator.getByRole('list', { name: 'Flags' }).getByRole('button', { name: /Naledi Bookings/ }).click()
  const flag = operator.getByRole('region', { name: 'Flag' })
  await expect(flag).toContainText(`${BUSINESS} · Report from the public · Low`)
  await expect(flag).toContainText(`Address: ${OWN_HOST}`)
  await expect(flag).toContainText('They wrote: This site keeps sending me reminders for a booking I never made.')
  await expect(flag).toContainText('Contact: thabo@example.co.za')

  // Take the app offline, with the reason.
  await flag.getByRole('button', { name: 'Take app offline' }).click()
  const ask = operator.getByRole('dialog', { name: /Take Naledi Bookings offline/ })
  await ask.getByLabel('Reason').fill('Reminders are going to people who never booked.')
  await ask.getByRole('button', { name: 'Take offline' }).click()
  await expect(flag).toContainText('App taken offline')

  // Visitors get a neutral page with nothing of the business on it.
  const gone = await request.get(LIVE_URL)
  expect(gone.status()).toBe(503)
  const html = await gone.text()
  expect(html).toContain('This app is unavailable')
  expect(html).not.toContain('Naledi')
  expect(html).not.toContain('082 555 0142')
  // The app sends nothing, and its owner is told why, by email and on the dashboard.
  expect(lastMail(OWNER)).toMatchObject({ subject: 'Naledi Bookings has been taken offline' })
  expect(lastMail(OWNER)?.body).toContain('Reminders are going to people who never booked.')
  const settings = await getJson<{ offline: string | null }>(owner, `/apps/${appId}/dashboard/settings`)
  expect(settings.offline).toBe('Reminders are going to people who never booked.')
  const preflight = await getJson<{ checks: Check[] }>(owner, `/apps/${appId}/publish`)
  expect(preflight.checks.find((c) => c.id === 'offline')).toMatchObject({ state: 'block' })
  // The owner cannot undo it by resuming the app.
  await owner.request.post(`/api/apps/${appId}/dashboard/pause`, { headers: origin(owner), data: { paused: false } })
  expect((await request.get(LIVE_URL)).status()).toBe(503)

  // The operator puts it back, and it answers again.
  await flag.getByRole('button', { name: 'Put back online' }).click()
  await expect(flag.getByRole('button', { name: 'Put back online' })).toHaveCount(0)
  await expect.poll(async () => (await request.get(LIVE_URL)).status(), { timeout: 2 * MINUTE }).toBe(200)
  expect(lastMail(OWNER)).toMatchObject({ subject: 'Naledi Bookings is back online' })
})

test('the operator adjusts credits, and a suspended workspace cannot publish', async () => {
  test.setTimeout(4 * MINUTE)
  await operator.goto('/admin/workspaces')
  await operator.getByRole('searchbox', { name: 'Search workspaces' }).fill(BUSINESS)
  const side = operator.getByRole('complementary', { name: 'Workspace' })
  await expect(side.getByRole('heading', { name: BUSINESS })).toBeVisible()
  await expect(side).toContainText(`Naledi Dlamini · ${OWNER}`)
  await expect(side).toContainText('Naledi Bookings (live)')
  await expect(side).toContainText('Sipho Mokoena')
  await expect(side.getByTestId('credits-left')).toHaveText(credits.toLocaleString('en-US'))

  // Credits, with the reason, which is kept.
  await side.getByLabel('Credits to add or remove').fill('+500')
  await side.getByLabel('Reason').fill('goodwill, failed build')
  await side.getByRole('button', { name: 'Apply' }).click()
  await expect(side.getByTestId('credits-left')).toHaveText((credits + 500).toLocaleString('en-US'))
  const ledger = await getJson<{ balance: number; entries: { kind: string; amount: number; reason: string }[] }>(owner, '/credits')
  expect(ledger.balance).toBe(credits + 500)
  expect(ledger.entries[0]).toMatchObject({ kind: 'adjustment', amount: 500, reason: 'goodwill, failed build' })

  // Suspend: nothing is built or published until it is lifted, and the owner is shown why.
  await side.getByRole('button', { name: 'Suspend' }).click()
  const ask = operator.getByRole('dialog', { name: new RegExp(`Suspend ${BUSINESS}`) })
  await ask.getByLabel('Reason').fill('Waiting for proof of a licence.')
  await ask.getByRole('button', { name: 'Suspend' }).click()
  await expect(side.getByTestId('suspended')).toContainText('Waiting for proof of a licence.')
  expect((await getJson<{ suspended: string | null }>(owner, '/me')).suspended).toBe('Waiting for proof of a licence.')
  const held = await getJson<{ canPublish: boolean; checks: Check[] }>(owner, `/apps/${appId}/publish`)
  expect(held.checks.find((c) => c.id === 'held')).toMatchObject({ state: 'block' })
  await owner.goto('/')
  await expect(owner.getByRole('alert')).toContainText('Building and publishing are on hold')
  // The published app stays up.
  expect((await owner.request.get(LIVE_URL)).status()).toBe(200)

  await side.getByRole('button', { name: 'Lift suspension' }).click()
  await expect(side.getByTestId('suspended')).toHaveCount(0)
  expect((await getJson<{ suspended: string | null }>(owner, '/me')).suspended).toBeNull()
})

test('a customer asks for a copy of their data and then for its deletion, and the owner approves', async ({ browser }) => {
  test.setTimeout(6 * MINUTE)
  customer = await person(browser, CUSTOMER, 'Thandi Nkosi')
  const { services } = (await (await customer.get(`${TEST_URL}/api/services`)).json()) as { services: { id: string }[] }
  const { stylists } = (await (await customer.get(`${TEST_URL}/api/stylists`)).json()) as { stylists: { id: string }[] }
  expect((await customer.post(`${TEST_URL}/api/bookings`, { data: { serviceId: services[0]!.id, stylistId: stylists[0]!.id, date: bookingDay(), time: '10:00' } })).status()).toBe(201)

  // Only someone signed in can ask, and asking twice is one request.
  const stranger = await (await browser.newContext({ ignoreHTTPSErrors: true, extraHTTPHeaders: { origin: TEST_URL } })).newPage()
  await stranger.goto(testLink)
  expect((await stranger.request.post(`${TEST_URL}/api/privacy/requests`, { data: { kind: 'copy' } })).status()).toBe(401)
  await stranger.context().close()
  // The app shows the notice as its owner saved it.
  const shown = (await (await customer.get(`${TEST_URL}/api/privacy`)).json()) as { notice: string; signedIn: boolean }
  expect(shown.notice).toContain('We keep booking records for five years.')
  expect(shown.signedIn).toBe(true)
  for (let i = 0; i < 2; i++) expect((await customer.post(`${TEST_URL}/api/privacy/requests`, { data: { kind: 'copy' } })).status()).toBe(200)

  // The request waits in Settings. Approving it writes the copy, which the owner downloads.
  await owner.goto(`/apps/${appId}?view=dashboard&section=settings`)
  const requests = owner.getByTestId('data-requests')
  await expect(requests.getByText('Thandi Nkosi · a copy of their data')).toHaveCount(1)
  await expect(requests).toContainText(`${CUSTOMER} · Test`)
  await requests.getByRole('button', { name: 'Approve', exact: true }).click()
  const [download] = await Promise.all([owner.waitForEvent('download'), requests.getByRole('link', { name: 'Download' }).click()])
  expect(download.suggestedFilename()).toMatch(new RegExp(`^${SLUG}-data-.*\\.zip$`))
  const zip = execFileSync('unzip', ['-p', await download.path()], { encoding: 'utf8' })
  expect(zip).toContain('Thandi Nkosi')
  expect(zip).toContain(CUSTOMER)
  // Their booking is in it: a row of the app's own that points at them.
  expect(execFileSync('unzip', ['-Z1', await download.path()], { encoding: 'utf8' }).split('\n')).toEqual(expect.arrayContaining(['account.csv', 'bookings-customer_id.csv']))

  // Deletion removes the person and what points at them, and what the platform kept for the app about them.
  expect(messages().some((m) => m.to === CUSTOMER)).toBe(true)
  expect((await customer.post(`${TEST_URL}/api/privacy/requests`, { data: { kind: 'delete' } })).status()).toBe(200)
  await owner.reload()
  await owner.getByTestId('data-requests').getByRole('button', { name: 'Approve and delete' }).click()
  await expect(owner.getByTestId('data-requests').getByText('Thandi Nkosi · delete their data')).toBeVisible()
  await expect(owner.getByTestId('data-requests').getByRole('button', { name: 'Approve and delete' })).toHaveCount(0)
  expect(((await (await customer.get(`${TEST_URL}/api/privacy`)).json()) as { signedIn: boolean }).signedIn).toBe(false)
  expect(messages().some((m) => m.to === CUSTOMER)).toBe(false)
  const rows = await getJson<{ total: number }>(owner, `/apps/${appId}/dashboard/data/bookings?env=test`)
  expect(rows.total).toBe(0)
})

test('every action is in the audit log', async () => {
  test.setTimeout(3 * MINUTE)
  await operator.goto('/admin/audit')
  const log = operator.getByTestId('audit')
  const search = operator.getByRole('searchbox', { name: 'Search the log' })
  const finds = async (text: string, row: RegExp) => {
    await search.fill(text)
    await expect(log.getByRole('row', { name: row }).first()).toBeVisible()
  }
  // The operator's own actions, each with who did it and from where.
  await finds(inviteCode, new RegExp(`Sipho Mokoena.*BMS Lab team.*Created invite ${inviteCode} for ${BUSINESS}.*\\d+\\.\\d+\\.x\\.x`))
  await finds('Naledi Bookings', /Sipho Mokoena.*Approved Naledi Bookings v1/)
  await finds('Naledi Bookings', /Sipho Mokoena.*Took Naledi Bookings offline · “Reminders are going to people who never booked\.”/)
  await finds('Naledi Bookings', /Sipho Mokoena.*Put Naledi Bookings back online/)
  await finds(BUSINESS, new RegExp(`Sipho Mokoena.*Added 500 credits to ${BUSINESS} · “goodwill, failed build”`))
  await finds(BUSINESS, new RegExp(`Sipho Mokoena.*Suspended workspace ${BUSINESS} · “Waiting for proof of a licence\\.”`))
  await finds(BUSINESS, new RegExp(`Sipho Mokoena.*Lifted the suspension of ${BUSINESS}`))
  await finds('second factor', /Sipho Mokoena.*Set up their second factor and opened the admin console/)
  // What the client did, and what the system did by itself.
  await finds(OWNER, /Client owner.*Accepted the terms, acceptable use policy and operator agreement/)
  await finds('Naledi Dlamini', /Naledi Dlamini.*Saved the privacy notice of Naledi Bookings/)
  await finds('Naledi Dlamini', new RegExp(`Naledi Dlamini.*Submitted version 1 of ${OWN_HOST.replaceAll('.', '\\.')} for review`))
  await finds('Naledi Dlamini', /Naledi Dlamini.*Approved a person’s request for their data to be deleted in Naledi Bookings/)
  await finds(OWN_HOST, new RegExp(`System.*Safety.*Took a report from the public about ${OWN_HOST.replaceAll('.', '\\.')}`))

  // The filter narrows it to the team, clients or the system.
  await search.fill('Naledi')
  await operator.getByRole('tab', { name: 'Clients' }).click()
  await expect(log.getByRole('row', { name: /Saved the privacy notice/ }).first()).toBeVisible()
  await expect(log.getByRole('row', { name: /BMS Lab team/ })).toHaveCount(0)

  // It downloads as CSV, and downloading it is itself in the log.
  const csv = await (await operator.request.get(`/api/admin/audit.csv?q=${encodeURIComponent(BUSINESS)}`)).text()
  expect(csv.split('\n')[0]).toBe('When,Who,Role,Action,Where')
  expect(csv).toContain(`Added 500 credits to ${BUSINESS} · “goodwill, failed build”`)
  await operator.getByRole('tab', { name: 'Team' }).click()
  await finds('CSV', /Sipho Mokoena.*Downloaded the audit log as CSV/)
})

test('no database role can change or delete an audit row', () => {
  // The platform's own role, which every service connects as, and the database's superuser.
  for (const role of ['bms_platform', 'postgres']) {
    const count = () => Number(/\n\s*(\d+)\s*\n/.exec(asRole(role, 'select count(*) from audit_log').said)![1])
    const before = count()
    expect(before).toBeGreaterThan(10)
    for (const statement of [`update audit_log set action = 'changed'`, 'delete from audit_log', 'truncate audit_log']) {
      const tried = asRole(role, statement)
      expect(tried.ok, `${role}: ${statement}`).toBe(false)
      expect(tried.said).toMatch(/The audit log cannot be changed or deleted|permission denied/)
    }
    expect(count()).toBeGreaterThanOrEqual(before)
  }
  // The platform's role has been refused the right itself, before the trigger is even reached.
  expect(asRole('bms_platform', `update audit_log set action = 'changed' where false`).said).toContain('permission denied')
  expect(asRole('postgres', 'select count(*) from audit_log').ok).toBe(true)

  // The nightly export runs and every export so far follows from the one before it.
  expect(ops<{ exported: string[] }>('audit:export').exported).toBeInstanceOf(Array)
  expect(ops<{ problems: string[] }>('audit:verify').problems).toEqual([])
})
