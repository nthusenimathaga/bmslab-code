import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { newPage, ops, signIn } from './helpers'

/**
 * Phase 5: the same app shows correctly in Test and in Live. Every write the studio attempts
 * against Live is refused by the database role itself. An export downloads as one zip.
 * Along the way: the Test version is private until its test link is on, Test messages reach
 * testers and nobody else, a blocked person is signed out, every look at Live is logged, and
 * pausing takes the Live app off its address.
 *
 * Runs against the local cluster. The salon example is built with the nine gates and put in
 * Test and Live by operator commands, so no model is involved.
 */

const repo = new URL('..', import.meta.url).pathname
const APP = 'examples/salon'
const run = Date.now()
const OWNER = `lerato+p5-${run}@example.co.za`
const BUSINESS = "Lerato's Hair Studio"
const SLUG = `salon-p${String(run).slice(-7)}`
const TEST_URL = `https://${SLUG}.preview.apps.localhost`
const LIVE_URL = `https://${SLUG}.apps.localhost`
// A different customer on every run, so earlier runs' sign-in codes never count against this one.
const CUSTOMER_PHONE = `+2782${String(run).slice(-7)}`
const CUSTOMER_SHOWN = `0${CUSTOMER_PHONE.slice(3, 5)} *** ${CUSTOMER_PHONE.slice(-4)}`
const MINUTE = 60_000

type Message = { channel: string; to: string; body: string; status: string; env: string }
type Refusal = { code: string; message: string }

let owner: Page
let customer: Page
let appId = ''
let testLink = ''
const scratch = mkdtempSync(join(tmpdir(), 'phase5-'))

const origin = () => ({ origin: new URL(owner.url()).origin })
const dashboard = (section: string) => owner.goto(`/apps/${appId}?view=dashboard&section=${section}`)
const panel = () => owner.getByRole('region', { name: 'Dashboard' })
const preview = () => owner.frameLocator('iframe[title="Preview"]')
const messages = () => ops<Message[]>('app:messages', SLUG, '--limit', '50')
const smsTo = (phone: string) => messages().filter((m) => m.channel === 'sms' && m.to === phone)
/** Flip the Test/Online switch, and wait until the platform has remembered it. */
const pickEnv = (name: 'Test' | 'Online') =>
  Promise.all([
    owner.waitForResponse((res) => res.url().endsWith(`/api/apps/${appId}/env`) && res.ok()),
    owner.getByRole('group', { name: 'Environment' }).getByRole('button', { name }).click(),
  ])
const getJson = async <T>(path: string) => (await (await owner.request.get(`/api${path}`)).json()) as T

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  // Signing in runs two operator commands in the API pod, which are slow on a busy machine.
  test.setTimeout(2 * MINUTE)
  owner = await newPage(browser)
  await owner.setViewportSize({ width: 1440, height: 900 })
  const invite = ops<{ code: string }>('invite:create', '--email', OWNER, '--business', BUSINESS)
  await signIn(owner, OWNER, invite.code)
  await owner.getByLabel('What you do').fill('Hair salon & barber')
  await owner.getByLabel('Town or city').fill('Soshanguve')
  await owner.getByLabel('Business phone').fill('82 555 0142')
  await owner.getByRole('checkbox').check()
  await owner.getByRole('button', { name: 'Continue' }).click()
  await expect(owner.getByRole('heading', { name: 'No apps yet' })).toBeVisible()
})

test.afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
  ops('app:delete', SLUG)
})

test('the salon is built, then put in Test and in Live', async ({ request }) => {
  test.setTimeout(25 * MINUTE)
  execFileSync('pnpm', ['sync-app', APP], { cwd: repo, stdio: 'inherit' })
  const gates = spawnSync('./scripts/gates.sh', [APP], { cwd: repo, encoding: 'utf8' })
  expect(gates.stdout + gates.stderr).toContain('All nine gates passed.')

  // The app belongs to the owner's workspace, so it shows in their studio.
  appId = ops<{ id: string }>('app:create', SLUG, '--name', 'Lerato Bookings', '--workspace', OWNER).id
  const bundle = execFileSync('tar', ['-czf', '-', '-C', `${APP}/.bundle`, '.'], { cwd: repo, maxBuffer: 64 * 1024 * 1024 })
  const kubectl = ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', '-i', 'deployment/api', '--', 'node', 'api/ops.cjs']
  const deployed = JSON.parse(execFileSync('kubectl', [...kubectl, 'app:deploy', SLUG], { input: bundle, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })) as { version: number; url: string }
  expect(deployed).toMatchObject({ version: 1, url: TEST_URL })

  // An operator command places a version in Live without a review. Publishing has its own check, in phase 6.
  expect(ops('app:release', SLUG)).toMatchObject({ version: 1, url: LIVE_URL })
  expect(await (await request.get(`${LIVE_URL}/api/health`)).json()).toEqual({ ok: true })
  expect(await (await request.get(LIVE_URL)).text()).toContain('<div id="root">')
})

test('the Test version is private until its test link is on', async ({ browser }) => {
  test.setTimeout(3 * MINUTE)
  // The owner's own browser is let in: the studio shows the app.
  await owner.goto(`/apps/${appId}`)
  await expect(preview().getByRole('link', { name: 'Book now' }).first()).toBeVisible({ timeout: MINUTE })

  // Anyone else is turned away at the edge.
  customer = await newPage(browser)
  expect((await customer.goto(TEST_URL))?.status()).toBe(403)
  await expect(customer.getByRole('heading', { name: 'Private Test version' })).toBeVisible()

  // Share: the link is off until the owner switches it on.
  await owner.getByRole('button', { name: 'More publish options' }).click()
  await owner.getByRole('menuitem', { name: 'Share' }).click()
  const share = owner.getByRole('dialog', { name: 'Share Lerato Bookings' })
  const toggle = share.getByRole('switch', { name: 'Turn test link on or off' })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(share.getByText('(you)')).toBeVisible()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  testLink = await share.getByRole('textbox', { name: 'Test link' }).inputValue()
  expect(testLink).toContain(`${TEST_URL}/?t=`)

  // The link lets a visitor in and leaves their address bar clean; it keeps working on later pages.
  await customer.goto(testLink)
  await expect(customer).toHaveURL(`${TEST_URL}/`)
  await expect(customer.getByRole('link', { name: 'Book now' }).first()).toBeVisible()

  // Switching it off shuts that visitor out again; switching it on makes a new link.
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  expect((await customer.goto(TEST_URL))?.status()).toBe(403)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  const second = await share.getByRole('textbox', { name: 'Test link' }).inputValue()
  expect(second).not.toBe(testLink)
  expect((await customer.goto(testLink))?.status()).toBe(403)
  testLink = second
  await share.getByRole('button', { name: 'Close' }).click()
})

test('a Test message reaches testers and nobody else', async () => {
  test.setTimeout(4 * MINUTE)
  // A customer the owner has not listed signs in: the code is logged but not sent.
  await customer.goto(testLink)
  await customer.getByRole('link', { name: 'Book now' }).first().click()
  await customer.getByRole('radio', { name: /Cut and style/ }).check()
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.getByRole('radio', { name: 'Zanele' }).check()
  // Late in the day today has no times left, so book on the next day the salon is open.
  await customer.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(1).click()
  await customer.getByRole('radiogroup', { name: 'Time' }).getByRole('radio', { disabled: false }).first().click()
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.getByLabel('Mobile number').fill(CUSTOMER_PHONE.replace('+27', '0'))
  await customer.getByRole('button', { name: 'Send code' }).click()
  await expect(customer.getByRole('heading', { name: 'Check your phone' })).toBeVisible()
  const [codeSms] = smsTo(CUSTOMER_PHONE)
  expect(codeSms).toMatchObject({ status: 'dropped', env: 'test' })

  await dashboard('messages')
  const log = panel().getByTestId('messages')
  await expect(log.getByRole('row').nth(1)).toContainText(CUSTOMER_SHOWN)
  await expect(log.getByRole('row').nth(1)).toContainText('Blocked (not a test contact)')

  // The owner adds the number as a tester; what the app sends it next is delivered.
  await panel().getByLabel('Add test contact').fill(CUSTOMER_PHONE.replace('+27', '0'))
  await panel().getByRole('button', { name: 'Add test contact' }).click()
  await expect(panel().getByTestId('testers')).toContainText(CUSTOMER_PHONE)

  await customer.getByRole('textbox', { name: 'Digit 1 of 6' }).pressSequentially(/code is (\d{6})/.exec(codeSms!.body)![1]!)
  await customer.getByLabel('Your name').fill('Thandi Mokoena')
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(customer.getByRole('heading', { name: "You're booked" })).toBeVisible()
  const [bookedSms] = smsTo(CUSTOMER_PHONE)
  expect(bookedSms!.body).toContain("You're booked: Cut and style with Zanele")
  expect(bookedSms!.status).toBe('sent')

  await owner.reload()
  await expect(log.getByRole('row').nth(1)).toContainText('Sent')
  await expect(log.getByRole('row').nth(1)).toContainText("You're booked")
  await expect(panel().getByText('1 SMS · 0 email')).toBeVisible()
})

test('the dashboard shows the app’s Test data, and Test can be changed', async () => {
  test.setTimeout(5 * MINUTE)
  // Overview: the figures the app declares, worked out from the Test database.
  await dashboard('overview')
  const kpis = panel().getByTestId('kpis')
  await expect(kpis).toContainText(/Bookings \(7 days\)\s*1/)
  await expect(kpis).toContainText(/Upcoming\s*1/)
  await expect(kpis).toContainText(/Booked value \(7 days\)\s*R350/)
  await expect(panel().getByRole('listitem').filter({ hasText: 'Test app' })).toContainText('Running')

  // Data: the app's tables with their rows. A row is added the way the owner would.
  await panel().getByRole('link', { name: 'Database' }).click()
  await expect(panel().getByRole('tab', { name: /^Bookings 1$/ })).toBeVisible()
  await panel().getByRole('tab', { name: /^Services/ }).click()
  await expect(panel().getByTestId('rows')).toContainText('Cut and style')
  await panel().getByRole('button', { name: 'Add record' }).click()
  const form = owner.getByRole('dialog', { name: 'Add to Services' })
  await form.getByLabel(/^Name/).fill('Test-only trim')
  await form.getByLabel(/^Minutes/).fill('30')
  // The database checks what is typed: a price that is not a number is refused in plain words.
  await form.getByLabel(/^Price cents/).fill('cheap')
  await form.getByRole('button', { name: 'Add record' }).click()
  await expect(form.getByRole('alert')).toContainText('That value is not allowed')
  await form.getByLabel(/^Price cents/).fill('9900')
  await form.getByRole('button', { name: 'Add record' }).click()
  await expect(panel().getByTestId('rows')).toContainText('Test-only trim')

  // A row is changed by opening it.
  await panel().getByRole('row', { name: /Test-only trim/ }).click()
  const edit = owner.getByRole('dialog', { name: 'Change this row of Services' })
  await edit.getByLabel(/^Minutes/).fill('45')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(panel().getByRole('row', { name: /Test-only trim/ }).getByRole('cell', { name: '45', exact: true })).toBeVisible()

  // The table downloads as CSV.
  const csv = await owner.request.get(`/api/apps/${appId}/dashboard/data/services/export?env=test`)
  expect(csv.headers()['content-type']).toContain('text/csv')
  expect(await csv.text()).toContain('Test-only trim')

  // Files: one goes up, shows with its size, and comes back down the same.
  await panel().getByRole('link', { name: 'Files' }).click()
  writeFileSync(join(scratch, 'price-list.txt'), 'Cut and style R350\n')
  await panel().getByTestId('file-picker').setInputFiles(join(scratch, 'price-list.txt'))
  await expect(panel().getByTestId('files')).toContainText('price-list.txt')
  await expect(panel().getByText(/^\d+ B of 1 GB$/)).toBeVisible()
  const file = await owner.request.get(`/api/apps/${appId}/dashboard/files/download?env=test&key=price-list.txt`)
  expect(await file.text()).toBe('Cut and style R350\n')

  // Users: the customer who signed in. Blocking them signs them out of the app.
  await panel().getByRole('link', { name: 'Users' }).click()
  const person = panel().getByRole('row', { name: /Thandi Mokoena/ })
  await expect(person).toContainText(CUSTOMER_SHOWN)
  await expect(person).toContainText('Customer')
  await expect(person).toContainText('Active')
  await person.getByRole('button', { name: 'More actions for Thandi Mokoena' }).click()
  await person.getByRole('menuitem', { name: 'Block' }).click()
  await expect(person).toContainText('Blocked')
  expect(await (await customer.request.get(`${TEST_URL}/api/auth/me`)).json()).toEqual({ user: null })
  await person.getByRole('button', { name: 'More actions for Thandi Mokoena' }).click()
  await person.getByRole('menuitem', { name: 'Unblock' }).click()
  await expect(person).toContainText('Active')

  // Logs: what the app recorded, in plain words. Lines take a few seconds to arrive.
  await panel().getByRole('link', { name: 'Activity History' }).click()
  const logs = panel().getByTestId('logs')
  await expect(async () => {
    await owner.reload()
    await expect(logs).toContainText('Thandi booked Cut and style with Zanele', { timeout: 5000 })
  }).toPass({ timeout: 2 * MINUTE })
  await expect(logs).toContainText(`SMS sent to ${CUSTOMER_SHOWN}`)
  await panel().getByRole('tab', { name: 'Sign-ins' }).click()
  await expect(logs).toContainText('signed in')
  await expect(logs).not.toContainText('Thandi booked')
  const download = await owner.request.get(`/api/apps/${appId}/dashboard/logs/download?env=test`)
  expect(await download.text()).toContain('Thandi booked Cut and style with Zanele')

  // The sections that belong to the app, not to Test or Live.
  await panel().getByRole('link', { name: 'Linked Services' }).click()
  await expect(panel().getByRole('button', { name: /^SMS/ })).toContainText('Active')
  await expect(panel().getByText('Your app needs no keys of your own.')).toBeVisible()
  await panel().getByRole('link', { name: 'Web Address' }).click()
  await expect(panel().getByRole('row', { name: new RegExp(`^${SLUG}\\.apps\\.localhost`) })).toContainText('Online & secure')
  await panel().getByRole('link', { name: 'Payments' }).click()
  // The salon takes deposits through the business's own PayFast account.
  await expect(panel().getByRole('heading', { name: 'PayFast', exact: true })).toBeVisible()
  await expect(panel().getByText('No payments yet.')).toBeVisible()
})

test('Live shows the same app with its own data, to look at and not to change', async () => {
  test.setTimeout(3 * MINUTE)
  await dashboard('data')
  await pickEnv('Online')

  // Everything says Live, and the chat is put away.
  await expect(owner.getByRole('status').filter({ hasText: 'You’re viewing Live' })).toBeVisible()
  await expect(owner.getByText('Online is view only')).toBeVisible()
  await expect(owner.getByLabel('Message')).toHaveCount(0)
  await expect(panel().getByText('Online data')).toBeVisible()

  // The same tables, holding Live's own rows: the salon's services, and none of Test's.
  await expect(panel().getByRole('tab', { name: /^Bookings 0$/ })).toBeVisible()
  await panel().getByRole('tab', { name: /^Services/ }).click()
  await expect(panel().getByTestId('rows')).toContainText('Cut and style')
  await expect(panel().getByTestId('rows')).not.toContainText('Test-only trim')
  await expect(panel().getByText('View only')).toBeVisible()
  await expect(panel().getByRole('button', { name: 'Add record' })).toHaveCount(0)

  await panel().getByRole('link', { name: 'Files' }).click()
  await expect(panel().getByText('No files here yet.')).toBeVisible()
  await expect(panel().getByText('View only')).toBeVisible()
  await panel().getByRole('link', { name: 'Users' }).click()
  await expect(panel().getByText('Nobody has signed in yet.')).toBeVisible()
  await panel().getByRole('link', { name: 'Messages' }).click()
  await expect(panel().getByText('Nothing sent by SMS yet.')).toBeVisible()
  await expect(panel().getByText('Testers')).toHaveCount(0)
  await panel().getByRole('link', { name: 'Overview' }).click()
  await expect(panel().getByTestId('kpis')).toContainText(/Bookings \(7 days\)\s*0/)
  // Nobody has called the Live app for a while, so it may have been put to sleep.
  await expect(panel().getByRole('listitem').filter({ hasText: 'Live app' })).toContainText(/Running|Asleep/)

  // The preview is the published app, at its own address.
  await owner.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Preview' }).click()
  await expect(owner.locator('iframe[title="Preview"]')).toHaveAttribute('src', new RegExp(`^${LIVE_URL}/`))
  await expect(preview().getByRole('link', { name: 'Book now' }).first()).toBeVisible({ timeout: MINUTE })

  // The switch is remembered for this person and this app.
  await owner.goto(`/apps/${appId}?view=dashboard&section=data`)
  await expect(owner.getByRole('group', { name: 'Viewing' }).getByRole('button', { name: 'Online' })).toHaveAttribute('aria-pressed', 'true')
  await expect(panel().getByText('Online data')).toBeVisible()

  // Every look at Live was written down, with who looked and at what.
  const reads = ops<{ email: string; section: string; target: string }[]>('app:live-reads', SLUG)
  expect(reads.every((r) => r.email === OWNER)).toBe(true)
  expect(reads).toContainEqual(expect.objectContaining({ section: 'data', target: 'services' }))
  expect(reads.map((r) => r.section)).toEqual(expect.arrayContaining(['overview', 'data', 'users', 'files', 'messages']))
})

test('every write the studio attempts against Live is refused by the database role itself', async () => {
  const send = (method: 'post' | 'patch' | 'delete', path: string, data?: object) =>
    owner.request[method](`/api/apps/${appId}/dashboard/${path}`, { headers: origin(), ...(data && { data }) })
  const refused = async (attempt: ReturnType<typeof send>) => {
    const res = await attempt
    expect(res.status()).toBe(403)
    expect(await res.json()).toEqual({ code: 'view_only', message: 'Live is view only. Switch to Test to make changes.' })
  }
  const liveServices = async () => (await getJson<{ tables: { name: string; rows: number }[] }>(`/apps/${appId}/dashboard/data?env=live`)).tables.find((t) => t.name === 'services')!.rows
  const before = await liveServices()
  const rows = await getJson<{ rows: { id: string }[] }>(`/apps/${appId}/dashboard/data/services?env=live`)

  // The studio's own routes, aimed at Live. The API does not check which side they are for:
  // Postgres refuses the role, and storage refuses the key.
  await refused(send('post', 'data/services?env=live', { name: 'Sneaked in', minutes: '30', price_cents: '100' }))
  await refused(send('patch', `data/services/${rows.rows[0]!.id}?env=live`, { name: 'Renamed in Live' }))
  await refused(send('patch', `users/00000000-0000-4000-8000-000000000000?env=live`, { role: 'owner' }))
  await refused(send('patch', `users/00000000-0000-4000-8000-000000000000?env=live`, { blocked: true }))
  await refused(owner.request.post(`/api/apps/${appId}/dashboard/files?env=live&name=sneaked.txt`, { headers: { ...origin(), 'content-type': 'text/plain' }, data: 'no' }))
  await refused(send('delete', 'files?env=live&key=sneaked.txt'))
  expect(await liveServices()).toBe(before)

  // The same in Test goes through, so it is Live's role that refuses and not the request.
  expect((await send('post', 'data/services?env=test', { name: 'Allowed in Test', minutes: '30', price_cents: '100' })).status()).toBe(200)

  // Straight at the database as the studio's Live role, in a transaction that asks to write:
  // every statement is refused for want of permission.
  const probe = ops<({ statement: string; refused: boolean } & Partial<Refusal>)[]>('app:probe-live', SLUG)
  expect(probe.length).toBeGreaterThan(20)
  expect(probe.filter((p) => !p.refused)).toEqual([])
  expect([...new Set(probe.map((p) => p.code))]).toEqual(['42501'])
  expect(probe.find((p) => p.statement === 'delete from "bookings"')?.message).toBe('permission denied for table bookings')
})

test('pausing takes the Live app off its address, and resuming brings it back', async ({ request }) => {
  test.setTimeout(5 * MINUTE)
  await dashboard('settings')

  // The name the business goes by on messages.
  await panel().getByLabel('Business name on messages and receipts').fill('Lerato’s Studio')
  await panel().getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel().getByText('Saved.')).toBeVisible()
  expect((await getJson<{ smsPrefix: string }>(`/apps/${appId}/dashboard/messages?env=test`)).smsPrefix).toBe('Lerato’s Studio:')

  await panel().getByRole('button', { name: 'Pause' }).click()
  await expect(panel().getByText('The app is paused')).toBeVisible()
  await expect.poll(async () => (await request.get(`${LIVE_URL}/api/health`)).status(), { timeout: MINUTE }).toBe(503)
  expect(await (await request.get(LIVE_URL)).text()).toContain('We’re taking a short break')
  // Test carries on while Live is paused.
  await request.get(testLink)
  expect((await request.get(`${TEST_URL}/api/health`)).status()).toBe(200)

  await panel().getByRole('button', { name: 'Resume' }).click()
  await expect(panel().getByText('Pause app')).toBeVisible({ timeout: 3 * MINUTE })
  await expect.poll(async () => (await request.get(`${LIVE_URL}/api/health`)).status(), { timeout: MINUTE }).toBe(200)
})

test('an export downloads as one zip', async () => {
  test.setTimeout(3 * MINUTE)
  await pickEnv('Test')
  await dashboard('settings')
  await expect(panel().getByText('This exports your Test data.')).toBeVisible()
  await panel().getByRole('button', { name: 'Export' }).click()

  const link = panel().getByTestId('export-download')
  await expect(link).toBeVisible({ timeout: MINUTE })
  await expect(panel().getByText(/Your Test export is ready until/)).toBeVisible()
  const [download] = await Promise.all([owner.waitForEvent('download'), link.click()])
  expect(download.suggestedFilename()).toMatch(new RegExp(`^${SLUG}-test-\\d{4}-\\d{2}-\\d{2}\\.zip$`))
  const zip = join(scratch, 'export.zip')
  await download.saveAs(zip)

  // One zip: every table as CSV, and the files. Nothing that would let someone sign in.
  execFileSync('unzip', ['-tq', zip])
  const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n')
  expect(names).toEqual(expect.arrayContaining(['data/services.csv', 'data/bookings.csv', 'data/stylists.csv', 'data/auth_users.csv', 'files/price-list.txt']))
  expect(names.filter((n) => /auth_(sessions|accounts|verifications|rate_limits)/.test(n))).toEqual([])
  const services = execFileSync('unzip', ['-p', zip, 'data/services.csv'], { encoding: 'utf8' })
  expect(services.split('\n')[0]).toContain('name')
  expect(services).toContain('Test-only trim')
  expect(execFileSync('unzip', ['-p', zip, 'data/bookings.csv'], { encoding: 'utf8' }).trim().split('\n')).toHaveLength(2)
  expect(execFileSync('unzip', ['-p', zip, 'files/price-list.txt'], { encoding: 'utf8' })).toBe('Cut and style R350\n')
})
