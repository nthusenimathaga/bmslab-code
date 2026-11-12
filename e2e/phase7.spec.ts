import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { SANDBOX, asForm, lastMail, md5, newPage, ops, payfastNotification, php, signIn } from './helpers'

/**
 * Phase 7: the salon app takes a PayFast sandbox deposit and records it from the verified
 * notification. A reminder reaches a tester and nobody else. STOP opts a number out. A top-up
 * adds credits. A send over quota is refused.
 * Along the way: an outside call goes only where the manifest allows and waits for the owner's
 * key, a monthly charge that fails gives a week before building pauses, and a help request
 * reaches the team and is answered.
 *
 * Runs against the local cluster, where PayFast, Resend and BulkSMS cannot call in. The checks
 * play their notifications in by hand, signed the way each provider signs them; a notification
 * that is not signed that way is refused. No model is involved.
 */

const repo = new URL('..', import.meta.url).pathname
const APP = 'examples/salon'
const run = Date.now()
const tail = String(run).slice(-7)
const OWNER = `lerato+p7-${run}@example.co.za`
const SECOND = `thabo+p7-${run}@example.co.za`
const SLUG = `salon-s${tail}`
const TEST_URL = `https://${SLUG}.preview.apps.localhost`
const HOOKS = 'https://build.bmslab.localhost/hooks'
// The business's phone, given at first setup. The salon treats it as its owner's.
const OWNER_PHONE = '+27825550142'
// Different customers on every run, so an earlier run's messages never count against this one.
const TESTER = `+2783${tail}`
const STRANGER = `+2784${tail}`
const BULKSMS_SECRET = 'local-bulksms-webhook'
const MINUTE = 60_000

type Message = { providerId: string | null; detail: string | null; channel: string; to: string; body: string; status: string; env: string }
type Booking = { id: string; depositCents: number; depositPaid: boolean; startsAt: string }
type Refusal = { code: string; message: string }
type Billing = { balance: number; due: { invoiceId: string; paused: boolean } | null; invoices: { number: number; description: string; status: string }[]; card: { saved: boolean } }

let owner: Page
let appId = ''
let testLink = ''
let tester: APIRequestContext
let stranger: APIRequestContext
let salonOwner: APIRequestContext
let testerBooking: Booking
let strangerBooking: Booking
const scratch = mkdtempSync(join(tmpdir(), 'phase7-'))

const kubectl = (...args: string[]) => execFileSync('kubectl', ['--context', 'k3d-bmslab', ...args], { encoding: 'utf8' })
const origin = () => ({ origin: new URL(owner.url()).origin })
const dashboard = (section: string) => owner.goto(`/apps/${appId}?view=dashboard&section=${section}`)
const panel = () => owner.getByRole('region', { name: 'Dashboard' })
const getJson = async <T>(page: Page, path: string) => (await (await page.request.get(`/api${path}`)).json()) as T
const messages = () => ops<Message[]>('app:messages', SLUG, '--limit', '200')
const smsTo = (phone: string) => messages().filter((m) => m.channel === 'sms' && m.to === phone)
const sql = (statement: string) => kubectl('-n', 'bmslab', 'exec', 'postgres-0', '--', 'psql', '-U', 'postgres', '-d', 'bms_platform', '-v', 'ON_ERROR_STOP=1', '-c', statement)

const notification = payfastNotification
const form = asForm
/** The hidden fields of the page that posts PayFast's form, in order. */
const fieldsOf = (html: string) => [...html.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)">/g)].map(([, name, value]) => [name!, value!.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))] as [string, string])

async function newOwner(page: Page, email: string, business: string) {
  const invite = ops<{ code: string }>('invite:create', '--email', email, '--business', business)
  await signIn(page, email, invite.code)
  await page.getByLabel('What you do').fill('Hair salon & barber')
  await page.getByLabel('Town or city').fill('Soshanguve')
  await page.getByLabel('Business phone').fill('82 555 0142')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'No apps yet' })).toBeVisible()
}

/** Sign someone in to the salon's Test version the way its pages do, reading the code from the message log. */
async function person(browser: Browser, phone: string, name: string): Promise<APIRequestContext> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, extraHTTPHeaders: { origin: TEST_URL } })
  // The test link lets this visitor in to the private Test version.
  await (await context.newPage()).goto(testLink)
  const api = context.request
  expect((await api.post(`${TEST_URL}/api/auth/phone-number/send-otp`, { data: { phoneNumber: phone } })).status()).toBe(200)
  const code = /code is (\d{6})/.exec(smsTo(phone)[0]!.body)![1]!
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

async function book(api: APIRequestContext, time: string): Promise<Booking> {
  const { services } = (await (await api.get(`${TEST_URL}/api/services`)).json()) as { services: { id: string; name: string }[] }
  const { stylists } = (await (await api.get(`${TEST_URL}/api/stylists`)).json()) as { stylists: { id: string }[] }
  const res = await api.post(`${TEST_URL}/api/bookings`, { data: { serviceId: services[0]!.id, stylistId: stylists[0]!.id, date: bookingDay(), time } })
  expect(res.status()).toBe(201)
  return ((await res.json()) as { booking: Booking }).booking
}

const remind = (booking: Booking) => salonOwner.post(`${TEST_URL}/api/owner/bookings/${booking.id}/remind`)

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  test.setTimeout(4 * MINUTE)
  owner = await newPage(browser)
  await owner.setViewportSize({ width: 1440, height: 900 })
  await newOwner(owner, OWNER, "Lerato's Hair Studio")
  // With a phone number on their account, the owner hears by SMS as well as email.
  await owner.request.patch('/api/me', { headers: origin(), data: { name: 'Lerato Mokoena', phone: '082 555 0142' } })
})

test.afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
  ops('plan:set', 'starter', '--sms', '100')
  ops('app:delete', SLUG)
})

test('the salon is built and put in Test', async ({ browser }) => {
  test.setTimeout(25 * MINUTE)
  execFileSync('pnpm', ['sync-app', APP], { cwd: repo, stdio: 'inherit' })
  const gates = spawnSync('./scripts/gates.sh', [APP], { cwd: repo, encoding: 'utf8' })
  expect(gates.stdout + gates.stderr).toContain('All nine gates passed.')

  appId = ops<{ id: string }>('app:create', SLUG, '--name', 'Lerato Bookings', '--workspace', OWNER).id
  const bundle = execFileSync('tar', ['-czf', '-', '-C', `${APP}/.bundle`, '.'], { cwd: repo, maxBuffer: 64 * 1024 * 1024 })
  const deployed = spawnSync('kubectl', ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', '-i', 'deployment/api', '--', 'node', 'api/ops.cjs', 'app:deploy', SLUG], { input: bundle, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  expect(JSON.parse(deployed.stdout)).toMatchObject({ version: 1 })
  testLink = ops<{ testLink: string }>('app:test-link', SLUG).testLink

  // One customer the owner lists as a tester, and one they do not.
  const added = await owner.request.post(`/api/apps/${appId}/dashboard/testers`, { headers: origin(), data: { contact: TESTER } })
  expect(added.status()).toBe(200)
  tester = await person(browser, TESTER, 'Thandi Nkosi')
  stranger = await person(browser, STRANGER, 'Sizwe Dlamini')
  testerBooking = await book(tester, '09:00')
  strangerBooking = await book(stranger, '11:00')
  expect(testerBooking).toMatchObject({ depositCents: 7000, depositPaid: false })
})

test('the salon takes a PayFast sandbox deposit and records it from the verified notification', async ({ request }) => {
  test.setTimeout(5 * MINUTE)
  const deposit = () => tester.post(`${TEST_URL}/api/bookings/${testerBooking.id}/deposit`)
  const paid = async () => ((await (await tester.get(`${TEST_URL}/api/bookings/mine`)).json()) as { bookings: Booking[] }).bookings.find((b) => b.id === testerBooking.id)!.depositPaid

  // Until the business connects its own PayFast account, nobody can be sent to pay.
  const early = await deposit()
  expect(early.status()).toBe(409)
  expect(((await early.json()) as Refusal).message).toContain('cannot be paid online yet')

  // The owner saves their PayFast sandbox keys as the app's Test keys.
  await dashboard('payments')
  await expect(panel().getByRole('heading', { name: 'PayFast', exact: true })).toBeVisible()
  await panel().getByLabel('Merchant ID').fill(SANDBOX.merchantId)
  await panel().getByLabel('Merchant key').fill(SANDBOX.merchantKey)
  await panel().getByLabel('Passphrase').fill(SANDBOX.passphrase)
  await panel().getByRole('button', { name: 'Save & verify' }).click()
  await expect(panel().getByText(`Merchant ${SANDBOX.merchantId} · verified with PayFast`)).toBeVisible()
  // Live keys are a separate set, and still missing: Publish says so.
  const preflight = await getJson<{ checks: { id: string; state: string; text: string }[] }>(owner, `/apps/${appId}/publish`)
  expect(preflight.checks.find((c) => c.id === 'payments')).toMatchObject({ state: 'block' })

  // The customer is sent to a page that posts PayFast's own form. The amount is the booking's deposit.
  const started = await deposit()
  expect(started.status()).toBe(200)
  const { url } = (await started.json()) as { url: string }
  expect(url.startsWith(`${HOOKS}/pay/`)).toBe(true)
  const paymentId = new URL(url).pathname.split('/').at(-1)!
  const page = await (await request.get(url)).text()
  expect(page).toContain('action="https://sandbox.payfast.co.za/eng/process"')
  const fields = fieldsOf(page)
  expect(Object.fromEntries(fields)).toMatchObject({ merchant_id: SANDBOX.merchantId, amount: '70.00', m_payment_id: paymentId, item_name: 'Deposit: Wash and blow-dry', notify_url: `${HOOKS}/payfast/${paymentId}` })
  // The form carries the signature PayFast will work out for itself from the same fields.
  const unsigned = fields.filter(([name]) => name !== 'signature')
  expect(fields.at(-1)).toEqual(['signature', md5(`${unsigned.map(([k, v]) => `${k}=${php(v)}`).join('&')}&passphrase=${php(SANDBOX.passphrase)}`)])

  // Coming back from PayFast's page proves nothing: the booking is unpaid until PayFast says otherwise.
  expect(await paid()).toBe(false)

  // A notification signed by someone who does not hold the passphrase is refused.
  const forged = await request.post(`${HOOKS}/payfast/${paymentId}`, { headers: form, data: notification(paymentId, '70.00', [], 'not-the-passphrase') })
  expect(forged.status()).toBe(400)
  // So is a real one for less than was asked.
  const short = await request.post(`${HOOKS}/payfast/${paymentId}`, { headers: form, data: notification(paymentId, '7.00') })
  expect(short.status()).toBe(400)
  expect(await paid()).toBe(false)

  // PayFast's own notification marks the payment paid, and the gateway tells the app.
  const real = notification(paymentId, '70.00')
  expect((await request.post(`${HOOKS}/payfast/${paymentId}`, { headers: form, data: real })).status()).toBe(200)
  await expect.poll(paid, { timeout: MINUTE }).toBe(true)

  // PayFast sending it twice changes nothing.
  expect((await request.post(`${HOOKS}/payfast/${paymentId}`, { headers: form, data: real })).status()).toBe(200)
  const recorded = ops<{ id: string; status: string; amountCents: number; payer: string; deliveredAt: string | null }[]>('app:payments', SLUG)
  expect(recorded).toHaveLength(1)
  expect(recorded[0]).toMatchObject({ id: paymentId, status: 'paid', amountCents: 7000, payer: 'Thandi Nkosi' })
  await expect.poll(() => ops<{ deliveredAt: string | null }[]>('app:payments', SLUG)[0]!.deliveredAt, { timeout: MINUTE }).not.toBeNull()

  // The owner sees it on the dashboard, and in the app's own log.
  await owner.reload()
  const row = panel().getByTestId('payments').getByRole('row').nth(1)
  await expect(row).toContainText('Deposit: Wash and blow-dry')
  await expect(row).toContainText('Thandi Nkosi')
  await expect(row).toContainText('R70')
  await expect(row).toContainText('Paid')
  await owner.screenshot({ path: 'test-results/phase7-payments.png' })
})

test('a reminder reaches a tester and nobody else', async ({ browser }) => {
  test.setTimeout(3 * MINUTE)
  salonOwner = await person(browser, OWNER_PHONE, 'Lerato Mokoena')
  expect((await remind(testerBooking)).status()).toBe(200)
  expect((await remind(strangerBooking)).status()).toBe(200)

  // The app was told the same thing both times. Only the tester's text was sent.
  expect(smsTo(TESTER)[0]).toMatchObject({ status: 'sent', env: 'test' })
  expect(smsTo(TESTER)[0]!.body).toContain('Lerato Bookings: Reminder: Wash and blow-dry')
  expect(smsTo(STRANGER)[0]).toMatchObject({ status: 'dropped', env: 'test' })
  expect(smsTo(STRANGER)[0]!.body).toContain('Reminder: Wash and blow-dry')
})

test('STOP opts a number out', async ({ request }) => {
  test.setTimeout(3 * MINUTE)
  const reminder = smsTo(TESTER)[0]!
  // What BulkSMS posts when someone replies, tied to the text they replied to.
  const reply = [{ id: `r${run}`, type: 'RECEIVED', from: TESTER.slice(1), to: '27871234567', body: 'Stop', relatedSentMessageId: reminder.providerId }]

  // BulkSMS does not sign its webhooks, so the address carries a secret. Without it, nothing is believed.
  expect((await request.post(`${HOOKS}/bulksms?secret=guess`, { data: reply })).status()).toBe(401)
  expect(smsTo(TESTER)[0]!.body).toContain('Reminder')

  expect((await request.post(`${HOOKS}/bulksms?secret=${BULKSMS_SECRET}`, { data: reply })).status()).toBe(200)
  // The law asks for a confirmation that names the business. It is the last text they get.
  expect(smsTo(TESTER)[0]).toMatchObject({ status: 'sent' })
  expect(smsTo(TESTER)[0]!.body).toBe('Lerato Bookings: You have opted out and will not receive further messages.')

  // From now on a text to that number is refused, and the app is told why.
  const again = await remind(testerBooking)
  expect(again.status()).toBe(409)
  expect((await again.json()) as Refusal).toMatchObject({ code: 'opted_out', message: 'Unsubscribed' })
  expect(smsTo(TESTER)[0]).toMatchObject({ status: 'refused', detail: 'Unsubscribed' })

  // A delivery report from the network lands on the text it is about.
  const report = [{ id: reminder.providerId, type: 'SENT', to: TESTER.slice(1), status: { id: 'DELIVERED.null', type: 'DELIVERED', subtype: null } }]
  expect((await request.post(`${HOOKS}/bulksms?secret=${BULKSMS_SECRET}`, { data: report })).status()).toBe(200)
  expect(smsTo(TESTER).find((m) => m.providerId === reminder.providerId)).toMatchObject({ status: 'delivered' })

  await dashboard('messages')
  const log = panel().getByTestId('messages')
  await expect(log.getByRole('row').nth(1)).toContainText('Not sent · Unsubscribed')
  await expect(log.getByRole('row', { name: /Reminder: Wash and blow-dry/ }).filter({ hasText: 'Delivered' })).toHaveCount(1)
})

test('a send over quota is refused', async () => {
  test.setTimeout(3 * MINUTE)
  // The stranger becomes a tester, so texts to them are really sent and count.
  expect((await owner.request.post(`/api/apps/${appId}/dashboard/testers`, { headers: origin(), data: { contact: STRANGER } })).status()).toBe(200)
  // The plan's daily limit is set to one more text than the app has sent today.
  const sentToday = messages().filter((m) => m.channel === 'sms' && m.env === 'test' && ['sent', 'delivered', 'queued'].includes(m.status)).length
  expect(ops('plan:set', 'starter', '--sms', String(sentToday + 1))).toMatchObject({ dailySms: sentToday + 1 })

  expect((await remind(strangerBooking)).status()).toBe(200)
  expect(smsTo(STRANGER)[0]).toMatchObject({ status: 'sent' })

  const over = await remind(strangerBooking)
  expect(over.status()).toBe(409)
  expect((await over.json()) as Refusal).toMatchObject({ code: 'over_quota' })
  expect(smsTo(STRANGER)[0]).toMatchObject({ status: 'refused' })
  expect(smsTo(STRANGER)[0]!.detail).toContain(`limit of ${sentToday + 1} texts for today`)

  await dashboard('messages')
  await expect(panel().getByText(`At your plan’s daily limit of ${sentToday + 1} SMS`)).toBeVisible()
  ops('plan:set', 'starter', '--sms', '100')
})

test('the owner adds a staff member from the dashboard', async () => {
  test.setTimeout(3 * MINUTE)
  const staff = `+2781${tail}`
  await dashboard('users')
  await panel().getByRole('button', { name: 'Invite user' }).click()
  const invite = panel().getByRole('form', { name: 'Invite user' })
  await invite.getByLabel('Name').fill('Zanele Khumalo')
  await invite.getByLabel('Phone number or email').fill(staff.replace('+27', '0'))
  await expect(invite.getByLabel('Role')).toHaveValue('staff')
  await invite.getByRole('button', { name: 'Send invite' }).click()
  await expect(panel().getByRole('status')).toContainText('Zanele Khumalo was added')
  const row = panel().getByTestId('users').getByRole('row', { name: /Zanele Khumalo/ })
  await expect(row).toContainText('Staff')
  // The invitation went out as the app's own message, so in Test it is held back from a stranger.
  expect(smsTo(staff)[0]).toMatchObject({ status: 'dropped' })
  expect(smsTo(staff)[0]!.body).toContain('Lerato Bookings: You have been added as staff. Sign in with this number: ')

  // When they sign in with that number, they have the role they were given.
  const again = await owner.request.post(`/api/apps/${appId}/dashboard/users?env=test`, { headers: origin(), data: { name: 'Zanele Khumalo', contact: staff, role: 'staff' } })
  expect(again.status()).toBe(409)
})

test('an outside call goes only where the manifest allows, and waits for the owner’s key', async () => {
  test.setTimeout(6 * MINUTE)
  // A later version that declares a map service and a key for it.
  const dir = join(scratch, 'maps')
  cpSync(`${repo}${APP}/.bundle`, dir, { recursive: true })
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Record<string, unknown>
  manifest.connectors = [{ name: 'maps', hosts: ['example.com'] }]
  manifest.keySlots = [{ name: 'MAPS_KEY', kind: 'server', usedFor: 'The map on the contact page' }]
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest))
  const bundle = execFileSync('tar', ['-czf', '-', '-C', dir, '.'], { maxBuffer: 64 * 1024 * 1024 })
  const deployed = spawnSync('kubectl', ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', '-i', 'deployment/api', '--', 'node', 'api/ops.cjs', 'app:deploy', SLUG], { input: bundle, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  expect(JSON.parse(deployed.stdout)).toMatchObject({ version: 2 })

  // The app's pod asks the gateway, with its own token, the way the SDK's connector() does.
  const call = (body: object) => {
    const script = `fetch(process.env.GATEWAY_URL + '/v1/egress', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.GATEWAY_TOKEN, 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(async (r) => console.log(JSON.stringify({ status: r.status, body: await r.json() })))`
    return JSON.parse(kubectl('-n', `app-${appId}`, 'exec', 'deployment/test', '--', 'node', '-e', script)) as { status: number; body: { code?: string; status?: number } }
  }
  expect(call({ connector: 'weather', url: 'https://example.com/' })).toMatchObject({ status: 403, body: { code: 'no_connector' } })
  expect(call({ connector: 'maps', url: 'https://example.org/' })).toMatchObject({ status: 403, body: { code: 'host_not_allowed' } })
  expect(call({ connector: 'maps', url: 'http://example.com/' }).status).toBe(400)
  // The key is asked for by name; the app never holds its value.
  const keyed = { connector: 'maps', url: 'https://example.com/?key={{MAPS_KEY}}' }
  expect(call(keyed)).toMatchObject({ status: 409, body: { code: 'key_missing' } })

  // The owner adds the key on the dashboard.
  await dashboard('connections')
  await expect(panel().getByText('MAPS_KEY')).toBeVisible()
  await expect(panel().getByText('The map on the contact page')).toBeVisible()
  const saved = await owner.request.put(`/api/apps/${appId}/dashboard/keys/MAPS_KEY?env=test`, { headers: origin(), data: { value: 'test-map-key-4f2a' } })
  expect(saved.status()).toBe(200)

  // Now the call is let through. Whether example.com answers depends on this machine's connection.
  const through = call(keyed)
  expect([200, 502]).toContain(through.status)
  if (through.status === 502) expect(through.body.code).toBe('call_failed')
})

test('a top-up adds credits', async ({ request }) => {
  test.setTimeout(4 * MINUTE)
  const before = (await getJson<Billing>(owner, '/billing')).balance

  // With no card saved yet, buying sends the owner to PayFast's page, which also saves the card.
  const first = await owner.request.post('/api/billing/topup', { headers: origin(), data: { credits: 500 } })
  const { paid, redirect } = (await first.json()) as { paid: boolean; redirect: string }
  expect(paid).toBe(false)
  const page = await (await owner.request.get(redirect)).text()
  expect(page).toContain('action="https://sandbox.payfast.co.za/eng/process"')
  const fields = Object.fromEntries(fieldsOf(page))
  expect(fields).toMatchObject({ amount: '250.00', subscription_type: '2', item_name: 'BMS Lab: 500 credit top-up' })
  const invoiceId = fields.m_payment_id!

  // Nothing is added until PayFast says the money moved.
  expect((await getJson<Billing>(owner, '/billing')).balance).toBe(before)
  const forged = await request.post('/api/hooks/payfast', { headers: form, data: notification(invoiceId, '250.00', [], 'not-the-passphrase') })
  expect(forged.status()).toBe(400)
  expect((await getJson<Billing>(owner, '/billing')).balance).toBe(before)

  const token: [string, string][] = [
    ['token', `tok-${run}`],
    ['billing_date', new Date().toISOString().slice(0, 10)],
  ]
  const real = notification(invoiceId, '250.00', token)
  expect((await request.post('/api/hooks/payfast', { headers: form, data: real })).status()).toBe(200)
  // Twice is once.
  expect((await request.post('/api/hooks/payfast', { headers: form, data: real })).status()).toBe(200)
  const after = await getJson<Billing>(owner, '/billing')
  expect(after.balance).toBe(before + 500)
  expect(after.card.saved).toBe(true)

  // With the card saved, the next top-up is one click.
  await owner.goto('/billing')
  await expect(owner.getByTestId('balance')).toHaveText((before + 500).toLocaleString('en-US'))
  await owner.getByRole('button', { name: 'Top up' }).click()
  await owner.getByRole('dialog').getByRole('button', { name: /Buy for R700/ }).click()
  await expect(owner.getByRole('status')).toContainText('1,500 credits added.')
  await expect(owner.getByTestId('balance')).toHaveText((before + 2000).toLocaleString('en-US'))
  await expect(owner.getByTestId('credits')).toContainText((before + 2000).toLocaleString('en-US'))

  // Each charge has an invoice, which downloads as a PDF. With usage this month, invoices are the second tab.
  const tab = owner.getByRole('tab', { name: 'Invoices' })
  if (await tab.isVisible()) await tab.click()
  const invoices = owner.getByTestId('invoices')
  await expect(invoices.getByRole('row')).toHaveCount(2)
  await expect(invoices).toContainText('1,500 credit top-up')
  await expect(invoices).toContainText('R700')
  const [download] = await Promise.all([owner.waitForEvent('download'), invoices.getByRole('button', { name: /Download invoice/ }).first().click()])
  expect(readFileSync(await download.path(), 'latin1').startsWith('%PDF-1.4')).toBe(true)
  await owner.screenshot({ path: 'test-results/phase7-billing.png' })
})

test('the monthly plan is charged, and a failed charge gives a week before building pauses', async ({ browser, request }) => {
  test.setTimeout(6 * MINUTE)
  const now = new Date()
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const firstOfNext = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`
  const monthName = next.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  // A workspace is first charged in the month after it was made. With a saved card it simply goes through.
  ops('billing:run', '--workspace', OWNER, '--date', firstOfNext)
  const charged = await getJson<Billing>(owner, '/billing')
  expect(charged.invoices.find((i) => i.description === `Starter plan · ${monthName}`)).toMatchObject({ status: 'paid' })
  expect(charged.due).toBeNull()
  // Running the charge again for the same month invoices nothing more.
  ops('billing:run', '--workspace', OWNER, '--date', firstOfNext)
  expect((await getJson<Billing>(owner, '/billing')).invoices.filter((i) => i.description.startsWith('Starter plan'))).toHaveLength(1)

  // A second business has no card saved, so its charge fails and it is told, by email and SMS.
  const second = await newPage(browser)
  await newOwner(second, SECOND, 'Thabo’s Tyres')
  const secondOrigin = { origin: new URL(second.url()).origin }
  const phone = `+2782${tail}`
  await second.request.patch('/api/me', { headers: secondOrigin, data: { name: 'Thabo Sithole', phone } })
  ops('billing:run', '--workspace', SECOND, '--date', firstOfNext)
  expect(lastMail(SECOND)?.subject).toBe('Monthly payment failed')
  expect(lastMail(phone)?.body).toContain('BMS Lab: Monthly payment failed.')
  const unpaid = await getJson<Billing>(second, '/billing')
  expect(unpaid.due).toMatchObject({ paused: false })
  await second.goto('/billing')
  await expect(second.getByRole('alert')).toContainText('failed. Pay before')

  // Eight days on and still unpaid: building is paused, and they are told once more.
  const me = await getJson<{ workspace: { id: string } }>(second, '/me')
  sql(`update billing set failed_at = now() - interval '8 days', reminded_at = now() - interval '3 days' where workspace_id = '${me.workspace.id}'`)
  ops('billing:run', '--workspace', SECOND)
  expect(lastMail(SECOND)?.subject).toBe('Building paused until your package is paid')
  await second.reload()
  await expect(second.getByRole('alert')).toContainText('Building paused')
  const paused = await getJson<Billing>(second, '/billing')
  expect(paused.due).toMatchObject({ paused: true })

  // Paying the invoice, on PayFast's page since there is no card, lifts the pause.
  const pay = await second.request.post(`/api/billing/invoices/${paused.due!.invoiceId}/pay`, { headers: secondOrigin })
  expect((await pay.json()) as { paid: boolean }).toMatchObject({ paid: false })
  const price = (ops<{ priceCents: number }>('plan:set', 'starter', '--sms', '100').priceCents / 100).toFixed(2)
  expect((await request.post('/api/hooks/payfast', { headers: form, data: notification(paused.due!.invoiceId, price, [['token', `tok2-${run}`]]) })).status()).toBe(200)
  const settled = await getJson<Billing>(second, '/billing')
  expect(settled.due).toBeNull()
  expect(settled.card.saved).toBe(true)
})

test('a help request reaches the team, and the answer comes back', async () => {
  test.setTimeout(3 * MINUTE)
  await owner.goto('/help')
  await owner.getByRole('button', { name: 'New help request' }).click()
  await owner.getByLabel('What’s it about?').selectOption({ label: 'Payments' })
  await owner.getByLabel('Which app?').selectOption({ label: 'Lerato Bookings' })
  await owner.getByLabel('Message').fill('How do I find my PayFast passphrase?')
  await expect(owner.getByRole('checkbox', { name: 'Let the team open my app in Test to look' })).toBeChecked()
  await owner.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(owner.getByText('Sent. We’ll reply here and by email.')).toBeVisible()
  const requests = owner.getByTestId('requests')
  await expect(requests).toContainText('How do I find my PayFast passphrase?')
  await expect(requests).toContainText('Waiting for the team')

  // The team sees it, with the app it is about, and may open that app in Test.
  const waiting = ops<{ id: string; app: string | null; messages: { text: string }[] }[]>('help:list')
  const mine = waiting.find((r) => r.messages[0]?.text === 'How do I find my PayFast passphrase?')!
  expect(mine.app).toBe('Lerato Bookings')
  expect(ops<{ url: string }>('help:open', mine.id).url).toContain(`${TEST_URL}/?t=`)

  ops('help:reply', mine.id, 'It is under Settings, then Security, in your PayFast dashboard.', '--name', 'Sipho')
  expect(lastMail(OWNER)?.subject).toBe('BMS Lab replied · Payments')
  await owner.reload()
  await expect(requests).toContainText('Answered')
  await requests.getByRole('button', { name: /How do I find my PayFast passphrase/ }).click()
  await expect(requests).toContainText('Sipho · BMS Lab')
  await expect(requests).toContainText('It is under Settings, then Security, in your PayFast dashboard.')
})
