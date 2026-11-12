import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { asForm, lastMail, newPage, openAdmin, ops, payfastNotification, savePrivacyNotice, signIn } from './helpers'

/**
 * Phase 6: the salon app goes through review and is live at its own address. A change is
 * published and rolled back in one action. If a new version doesn't fit the data already in
 * Live, publishing stops and says why in plain words. A version that deletes a table is never
 * accepted. An idle app sleeps and wakes on the next request.
 * Along the way: the reviewer asks for changes and the owner answers, a domain is connected
 * and made the primary address, a domain is bought, pausing shows the "taking a break" page,
 * and deleting takes the app offline.
 *
 * Runs against the local cluster. Versions are put in Test by operator commands, so no model
 * is involved; everything from Publish on is done the way an owner and a reviewer would.
 */

const repo = new URL('..', import.meta.url).pathname
const APP = 'examples/salon'
const run = Date.now()
const tail = String(run).slice(-7)
const OWNER = `lerato+p6-${run}@example.co.za`
const REVIEWER = `sipho+p6-${run}@example.co.za`
const SLUG = `salon-r${tail}`
const OWN_HOST = `${SLUG}.apps.localhost`
const LIVE_URL = `https://${OWN_HOST}`
// A domain the owner "has". Chrome and Node both resolve anything under .localhost to this machine.
const DOMAIN = `book.lerato${tail}.localhost`
const DOMAIN_URL = `https://${DOMAIN}`
const BOUGHT = `lerato${tail}.co.za`
const MINUTE = 60_000

let owner: Page
let reviewer: Page
let appId = ''
const scratch = mkdtempSync(join(tmpdir(), 'phase6-'))

const kubectl = (...args: string[]) => execFileSync('kubectl', ['--context', 'k3d-bmslab', ...args], { encoding: 'utf8' })
const origin = () => ({ origin: new URL(owner.url()).origin })
const dashboard = (section: string) => owner.goto(`/apps/${appId}?view=dashboard&section=${section}`)
const panel = () => owner.getByRole('region', { name: 'Dashboard' })
const getJson = async <T>(path: string) => (await (await owner.request.get(`/api${path}`)).json()) as T
const liveTables = async () => (await getJson<{ tables: { name: string }[] }>(`/apps/${appId}/dashboard/data?env=live`)).tables.map((t) => t.name)
const liveReplicas = () => kubectl('-n', `app-${appId}`, 'get', 'deployment', 'live', '-o', 'jsonpath={.spec.replicas}').trim()
/** Run SQL in the app's Live database, as its customers' use of the app would have. */
const liveSql = (sql: string) => kubectl('-n', 'bmslab', 'exec', 'postgres-0', '--', 'psql', '-U', 'postgres', '-d', `app_${appId}_live`, '-v', 'ON_ERROR_STOP=1', '-c', sql)

/** Put a bundle in Test as the next version, the way a build would. Gives back what the operator command said. */
function deploy(dir: string) {
  const bundle = execFileSync('tar', ['-czf', '-', '-C', dir, '.'], { maxBuffer: 64 * 1024 * 1024 })
  return spawnSync('kubectl', ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', '-i', 'deployment/api', '--', 'node', 'api/ops.cjs', 'app:deploy', SLUG], {
    input: bundle,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

/** A copy of the salon's bundle with a mark in its page and more in its schema: a later version. */
function variant(name: string, mark: string, schema: string) {
  const dir = join(scratch, name)
  cpSync(`${repo}${APP}/.bundle`, dir, { recursive: true })
  const page = join(dir, 'web/index.html')
  writeFileSync(page, readFileSync(page, 'utf8').replace('</head>', `<meta name="release" content="${mark}"></head>`))
  appendFileSync(join(dir, 'schema.sql'), `\n${schema}\n`)
  return dir
}

const WAITLIST = `CREATE TABLE "waitlist" (\n\t"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,\n\t"phone" text NOT NULL\n);`
const WAITLIST_UNIQUE = `CREATE UNIQUE INDEX "waitlist_phone_unique" ON "waitlist" USING btree ("phone");`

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

/** Open Publish and wait for the checklist. */
async function openPublish() {
  await owner.goto(`/apps/${appId}`)
  await owner.getByRole('button', { name: 'Publish', exact: true }).click()
  const dialog = owner.getByRole('dialog', { name: 'Publish' })
  await expect(dialog.getByTestId('publish-checks')).toBeVisible({ timeout: 2 * MINUTE })
  return dialog
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  test.setTimeout(4 * MINUTE)
  owner = await newPage(browser)
  await owner.setViewportSize({ width: 1440, height: 900 })
  await newOwner(owner, OWNER, "Lerato's Hair Studio")
  // The reviewer is someone who signs in like anyone else and is then made one of the team.
  reviewer = await newPage(browser)
  await reviewer.setViewportSize({ width: 1440, height: 900 })
  await newOwner(reviewer, REVIEWER, 'BMS Lab')
  await reviewer.request.patch('/api/me', { headers: { origin: new URL(reviewer.url()).origin }, data: { name: 'Sipho Mokoena', phone: null } })
  expect(ops('operator:add', REVIEWER)).toEqual({ email: REVIEWER, operator: true })
  // The review page is part of the admin console, which asks for a second factor.
  await openAdmin(reviewer)
})

test.afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
  ops('app:delete', SLUG)
})

test('the salon is built and put in Test', async () => {
  test.setTimeout(25 * MINUTE)
  execFileSync('pnpm', ['sync-app', APP], { cwd: repo, stdio: 'inherit' })
  const gates = spawnSync('./scripts/gates.sh', [APP], { cwd: repo, encoding: 'utf8' })
  expect(gates.stdout + gates.stderr).toContain('All nine gates passed.')

  appId = ops<{ id: string }>('app:create', SLUG, '--name', 'Lerato Bookings', '--workspace', OWNER).id
  expect(JSON.parse(deploy(`${repo}${APP}/.bundle`).stdout)).toMatchObject({ version: 1 })

  // The salon takes deposits, so Publish will not go ahead without the business's live PayFast keys.
  const saved = await owner.request.put(`/api/apps/${appId}/dashboard/payments/keys?env=live`, {
    headers: origin(),
    data: { merchantId: '10000100', merchantKey: '46f0cd694581a', passphrase: 'jt7NOE43FZPn' },
  })
  expect(saved.status()).toBe(200)
  // Nor without a privacy notice the owner has read and saved.
  await savePrivacyNotice(owner, appId)
})

test('the first publish waits for review, and the reviewer can ask for changes', async ({ request }) => {
  test.setTimeout(8 * MINUTE)
  // Nothing is at the app's address yet.
  const before = await request.get(LIVE_URL)
  expect(before.status()).toBe(404)
  expect(await before.text()).toContain('Nothing here yet')

  // Publish: the version, the address and the checklist. A first publish needs the owner's tick.
  const dialog = await openPublish()
  await expect(dialog.getByText('Version 1')).toBeVisible()
  await expect(dialog.getByText(OWN_HOST)).toBeVisible()
  await expect(dialog.getByTestId('publish-checks')).toContainText('Online storage ready')
  await expect(dialog.locator('[data-state="block"]')).toHaveCount(0)
  await expect(dialog.getByText('Our team checks your app before it goes online for customers.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Publish' })).toBeDisabled()
  await dialog.getByRole('checkbox', { name: 'I understand live data starts empty' }).check()
  await dialog.getByRole('button', { name: 'Publish' }).click()

  // Submitted: the trail shows where it is, and nothing is live yet.
  await expect(owner).toHaveURL(new RegExp(`/apps/${appId}/release$`))
  await expect(owner.getByRole('heading', { name: 'Being Checked by Our Team' })).toBeVisible()
  await expect(owner.getByTestId('release-state')).toHaveText('Being checked')
  await expect(owner.getByTestId('review-trail').getByRole('listitem')).toHaveText([/Submitted.*version 1/, /Automatic checks done/, /Team review.*In progress/, new RegExp(`Live.*${OWN_HOST}`)])
  expect((await request.get(LIVE_URL)).status()).toBe(404)

  // A second submission cannot be made while one is waiting.
  const again = await owner.request.post(`/api/apps/${appId}/publish`, { headers: origin(), data: { understood: true } })
  expect(again.status()).toBe(409)
  expect(await again.json()).toMatchObject({ code: 'blocked', message: 'Version 1 is being checked' })

  // The reviewer's queue is closed to everyone else.
  expect((await owner.request.get('/api/admin/reviews')).status()).toBe(404)
  await reviewer.goto('/admin/review')
  const queue = reviewer.getByRole('list', { name: 'Queue' })
  await queue.getByRole('button', { name: /Lerato Bookings/ }).click()
  const details = reviewer.getByRole('region', { name: 'Details' })
  await expect(details.getByRole('heading', { name: 'Lerato Bookings' })).toBeVisible()
  await expect(details).toContainText(`${OWN_HOST} · version 1 · First time online`)
  await expect(details).toContainText('Sign-in · sms, email')
  await expect(details).toContainText('Online storage ready')
  // Approve waits for the checklist.
  await expect(details.getByRole('button', { name: 'Approve' })).toBeDisabled()

  // Open preview shows the reviewer the version that was submitted.
  const [shown] = await Promise.all([reviewer.context().waitForEvent('page'), details.getByRole('button', { name: 'Open preview' }).click()])
  await expect(shown.getByRole('link', { name: 'Book now' }).first()).toBeVisible({ timeout: MINUTE })
  await shown.close()

  // Request changes: a note and the items to fix reach the owner, on the page and by email.
  await details.getByRole('button', { name: 'Request fixes' }).click()
  await details.getByLabel('What the owner needs to change').fill('Please add your salon’s address and a contact number to the footer.')
  await details.getByLabel('Items, one on each line').fill('Business address in the footer\nContact number in the footer')
  await details.getByRole('button', { name: 'Send to the owner' }).click()
  await expect(queue.getByRole('button', { name: /Lerato Bookings/ })).toContainText('Changes asked')

  await owner.reload()
  await expect(owner.getByRole('heading', { name: 'Fixes Needed' })).toBeVisible()
  await expect(owner.getByText('Sipho · BMS Lab team')).toBeVisible()
  await expect(owner.getByText('Please add your salon’s address and a contact number to the footer.')).toBeVisible()
  await expect(owner.getByText('Business address in the footer')).toBeVisible()
  await expect(owner.getByRole('button', { name: 'Fix it with the builder' })).toBeVisible()
  expect(lastMail(OWNER)?.subject).toBe('Lerato Bookings: fixes needed')

  // The owner replies, and the reviewer reads it.
  await owner.getByRole('button', { name: 'Reply to reviewer' }).click()
  await owner.getByLabel('Your reply').fill('Both are on the Contact page, linked from every screen.')
  await owner.getByRole('button', { name: 'Send reply' }).click()
  await expect(owner.getByTestId('review-thread')).toContainText('Both are on the Contact page')
  await reviewer.reload()
  await reviewer.getByRole('list', { name: 'Queue' }).getByRole('button', { name: /Lerato Bookings/ }).click()
  await expect(reviewer.getByTestId('review-thread')).toContainText('Both are on the Contact page')
  expect((await request.get(LIVE_URL)).status()).toBe(404)
})

test('once approved, the salon is live at its own address', async ({ request }) => {
  test.setTimeout(12 * MINUTE)
  // The owner publishes again. It is still a first publish, so it is reviewed again.
  const dialog = await openPublish()
  await dialog.getByRole('checkbox', { name: 'I understand live data starts empty' }).check()
  await dialog.getByRole('button', { name: 'Publish' }).click()
  await expect(owner.getByRole('heading', { name: 'Being Checked by Our Team' })).toBeVisible()

  await reviewer.goto('/admin/review')
  await reviewer.getByRole('list', { name: 'Queue' }).getByRole('button', { name: /Lerato Bookings/ }).click()
  const details = reviewer.getByRole('region', { name: 'Details' })
  for (const tick of ['Legal in South Africa', 'Messaging has consent', 'Business details shown', 'Matches approved plan']) await details.getByRole('checkbox', { name: tick }).check()
  await details.getByRole('button', { name: 'Approve' }).click()
  await expect(reviewer.getByRole('list', { name: 'Queue' }).getByRole('button', { name: /Lerato Bookings/ })).toHaveCount(0)

  // The owner's page follows the rollout by itself and ends on "You're live".
  await expect(owner.getByRole('heading', { name: 'You’re Online!' })).toBeVisible({ timeout: 8 * MINUTE })
  await expect(owner.getByTestId('release-state')).toHaveText('Online')
  await expect(owner.getByTestId('live-address')).toHaveText(OWN_HOST)
  await expect(owner.getByText(/Version 1 · approved today/)).toBeVisible()
  expect(lastMail(OWNER)?.subject).toBe('Lerato Bookings: is online')

  // The app answers at its address: its pages from storage, its API from its pod.
  const page = await request.get(LIVE_URL)
  expect(page.status()).toBe(200)
  expect(await page.text()).toContain('<div id="root">')
  expect(page.headers()['content-security-policy']).toContain('frame-ancestors')
  expect((await request.get(`${LIVE_URL}/my-bookings`)).status()).toBe(200)
  expect(await (await request.get(`${LIVE_URL}/api/health`)).json()).toEqual({ ok: true })
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text())?.[1]
  expect(script).toBeTruthy()
  const asset = await request.get(`${LIVE_URL}${script}`)
  expect(asset.headers()['content-type']).toContain('text/javascript')
  expect(asset.headers()['cache-control']).toContain('immutable')

  // A QR code for the front desk, and a poster that downloads as a PDF.
  await expect(owner.getByRole('img', { name: `QR code for ${OWN_HOST}` })).toBeVisible()
  const [poster] = await Promise.all([owner.waitForEvent('download'), owner.getByRole('button', { name: 'Download poster' }).click()])
  const file = join(scratch, 'poster.pdf')
  await poster.saveAs(file)
  expect(readFileSync(file, 'latin1')).toMatch(/^%PDF-1\.4[\s\S]*Scan to open on your phone[\s\S]*%%EOF\n$/)

  // History knows which version is live. There is nothing to roll back to yet.
  await owner.goto(`/apps/${appId}/history`)
  await expect(owner.getByTestId('live-version')).toContainText('Online is on version 1')
  await expect(owner.getByRole('button', { name: /Roll back/ })).toHaveCount(0)
})

test('a change is published and rolled back in one action', async ({ request }) => {
  test.setTimeout(12 * MINUTE)
  // Version 2 adds a table and changes the page.
  expect(JSON.parse(deploy(variant('v2', 'two', WAITLIST)).stdout)).toMatchObject({ version: 2 })

  // Not a first publish, and nothing new for a person to look at: it goes straight out.
  const dialog = await openPublish()
  await expect(dialog.getByText('Version 2')).toBeVisible()
  await expect(dialog.getByTestId('publish-checks')).toContainText('Safe for your Online data')
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await expect(dialog.getByText(/reviewed by the BMS Lab team/)).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Publish' }).click()
  await expect(owner.getByRole('heading', { name: 'You’re Online!' })).toBeVisible({ timeout: 8 * MINUTE })
  await expect(owner.getByText(/Version 2 · published today/)).toBeVisible()

  // Live now serves version 2, and its database has the new table.
  expect(await (await request.get(LIVE_URL)).text()).toContain('<meta name="release" content="two">')
  expect(await (await request.get(`${LIVE_URL}/api/health`)).json()).toEqual({ ok: true })
  expect(await liveTables()).toContain('waitlist')

  // Roll back, from History: one press.
  await owner.goto(`/apps/${appId}/history`)
  await expect(owner.getByTestId('live-version')).toContainText('Online is on version 2')
  await owner.getByRole('button', { name: 'Roll back to version 1' }).click()
  await expect(owner.getByRole('heading', { name: 'Live is back on version 1' })).toBeVisible({ timeout: 5 * MINUTE })

  // Customers see version 1 again. What version 2 added to the database is left in place.
  await expect.poll(async () => (await (await request.get(LIVE_URL)).text()).includes('content="two"'), { timeout: MINUTE }).toBe(false)
  expect(await (await request.get(`${LIVE_URL}/api/health`)).json()).toEqual({ ok: true })
  expect(await liveTables()).toContain('waitlist')
  // There is nothing further back to roll to.
  await owner.goto(`/apps/${appId}/history`)
  await expect(owner.getByTestId('live-version')).toContainText('Online is on version 1')
  await expect(owner.getByRole('button', { name: /Roll back/ })).toHaveCount(0)
})

test('a version that doesn’t fit Live’s data is stopped with a plain reason',async ({ request }) => {
  test.setTimeout(8 * MINUTE)
  // Live's customers have put the same number on the waiting list twice. Test has no such rows.
  liveSql(`insert into waitlist (phone) values ('0825550142'), ('0825550142')`)
  // Version 3 wants every number on the list to be different. Test takes it.
  expect(JSON.parse(deploy(variant('v3', 'three', `${WAITLIST}\n${WAITLIST_UNIQUE}`)).stdout)).toMatchObject({ version: 3 })

  // Publish says why it cannot go to Live, in words an owner can act on, and will not start.
  const dialog = await openPublish()
  const reason = 'Live has records in “waitlist” that share the same phone, and this version needs each one to be different. Put those records right in your live app, then publish again.'
  await expect(dialog.locator('[data-state="block"]')).toHaveText(new RegExp(reason))
  await expect(dialog.locator('[data-state="block"]').getByRole('button', { name: 'Fix' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Publish' })).toBeDisabled()
  const refused = await owner.request.post(`/api/apps/${appId}/publish`, { headers: origin(), data: {} })
  expect(refused.status()).toBe(409)
  expect(await refused.json()).toEqual({ code: 'blocked', message: reason })
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  // Live was not touched: still version 1, both rows still there, no index.
  expect(await (await request.get(LIVE_URL)).text()).not.toContain('content="three"')
  expect(liveSql('select count(*) from waitlist')).toContain('2')
  expect(liveSql(`select count(*) from pg_indexes where indexname = 'waitlist_phone_unique'`)).toMatch(/\n\s+0\n/)

  // A version that would drop a table and its data is refused outright, before it is ever a version.
  const dropping = deploy(`${repo}${APP}/.bundle`)
  expect(dropping.status).not.toBe(0)
  expect(dropping.stderr).toContain('This version\'s schema change is not allowed')
  expect(dropping.stderr).toContain('Drops a table or column together with its data')

  // Once the owner has put the records right, the same version publishes.
  liveSql(`delete from waitlist`)
  const clear = await openPublish()
  await expect(clear.locator('[data-state="block"]')).toHaveCount(0)
  await clear.getByRole('button', { name: 'Publish' }).click()
  await expect(owner.getByRole('heading', { name: 'You’re Online!' })).toBeVisible({ timeout: 8 * MINUTE })
  expect(await (await request.get(LIVE_URL)).text()).toContain('content="three"')
  expect(liveSql(`select count(*) from pg_indexes where indexname = 'waitlist_phone_unique'`)).toMatch(/\n\s+1\n/)
})

test('a domain is connected, made the primary address, and another is bought', async ({ request }) => {
  test.setTimeout(8 * MINUTE)
  await dashboard('domain')
  const addresses = panel().getByTestId('addresses')
  await expect(addresses.getByRole('row', { name: new RegExp(`^${OWN_HOST.replaceAll('.', '\\.')} Main address`) })).toContainText('Online & secure')

  // Connect a domain the owner has. It waits for its DNS record, and the page says which.
  await panel().getByLabel('Domain you own').fill(`https://${DOMAIN}/`)
  await panel().getByRole('button', { name: 'Link' }).click()
  await expect(addresses.getByRole('row', { name: new RegExp(DOMAIN) })).toContainText('Waiting for domain setup')
  const pending = panel().getByTestId('pending-domain')
  await expect(pending.getByRole('heading', { name: `Finish connecting ${DOMAIN}` })).toBeVisible()
  await expect(pending.getByRole('row').nth(1)).toHaveText(new RegExp(`CNAME\\s*book\\s*${OWN_HOST}`))
  // Until it is verified the edge will get no certificate for it, and it serves nothing.
  expect((await request.get(`/api/edge/tls?domain=${DOMAIN}`)).status()).toBe(404)
  await pending.getByRole('button', { name: 'Check again' }).click()
  await expect(pending.getByText(/Last checked now/)).toBeVisible()
  await expect(addresses.getByRole('row', { name: new RegExp(DOMAIN) })).toContainText('Waiting for domain setup')

  // The owner adds the record where they bought the domain. The next check finds it.
  ops('dns:fake', DOMAIN, 'CNAME', OWN_HOST)
  await pending.getByRole('button', { name: 'Check again' }).click()
  await expect(addresses.getByRole('row', { name: new RegExp(DOMAIN) })).toContainText('Online & secure', { timeout: 3 * MINUTE })
  await expect(pending).toHaveCount(0)
  expect((await request.get(`/api/edge/tls?domain=${DOMAIN}`)).status()).toBe(200)
  expect((await request.get(`/api/edge/tls?domain=someone-else.example.com`)).status()).toBe(404)

  // Verified but not primary: it sends visitors to the address that is.
  await expect.poll(async () => (await request.get(DOMAIN_URL, { maxRedirects: 0 })).headers().location, { timeout: MINUTE }).toBe(`${LIVE_URL}/`)

  // Made primary, the two swap: the domain serves the app and the app's own address redirects to it.
  await addresses.getByRole('row', { name: new RegExp(DOMAIN) }).getByRole('button', { name: 'Make main' }).click()
  await expect(addresses.getByRole('row', { name: new RegExp(DOMAIN) })).toContainText('Main address', { timeout: 3 * MINUTE })
  await expect.poll(async () => (await request.get(`${LIVE_URL}/book?x=1`, { maxRedirects: 0 })).headers().location, { timeout: MINUTE }).toBe(`${DOMAIN_URL}/book?x=1`)
  expect(await (await request.get(DOMAIN_URL)).text()).toContain('<div id="root">')
  await expect.poll(async () => (await request.get(`${DOMAIN_URL}/api/health`)).status(), { timeout: 2 * MINUTE }).toBe(200)

  // Buy a domain: search, add one to the order, and it comes back registered and connected.
  await panel().getByRole('button', { name: 'Buy a web address' }).click()
  await panel().getByLabel('Search domains').fill(`lerato${tail}`)
  await panel().getByRole('button', { name: 'Search' }).click()
  const offers = panel().getByTestId('offers')
  await expect(offers.getByRole('listitem')).toHaveCount(4)
  const offer = offers.getByRole('listitem').filter({ hasText: BOUGHT })
  await expect(offer).toContainText('Available')
  await expect(offer).toContainText('R99 / year')
  await offer.getByRole('button', { name: 'Add' }).click()
  await expect(panel().getByText(`${BOUGHT} · 1 year`)).toBeVisible()
  await expect(panel().getByText('Total')).toBeVisible()
  // The workspace has no card saved, so buying sends the owner to PayFast's page to pay. The
  // page is kept from loading here: PayFast cannot call back into this machine anyway.
  await owner.route('**/api/billing/pay/*', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'On the way to PayFast' }))
  const [pay] = await Promise.all([owner.waitForRequest(/\/api\/billing\/pay\//), panel().getByRole('button', { name: 'Buy & link' }).click()])
  await owner.unroute('**/api/billing/pay/*')
  const invoiceId = pay.url().split('/').at(-1)!
  // Nothing is registered until PayFast says the money moved.
  const unpaid = await getJson<{ domain: string; available: boolean }[]>(`/apps/${appId}/domains/search?q=lerato${tail}`)
  expect(unpaid.find((o) => o.domain === BOUGHT)).toMatchObject({ available: true })
  expect((await request.post('/api/hooks/payfast', { headers: asForm, data: payfastNotification(invoiceId, '99.00', [['token', `tok-${run}`]]) })).status()).toBe(200)
  await dashboard('domain')
  await expect(addresses.getByRole('row', { name: new RegExp(`^${BOUGHT.replaceAll('.', '\\.')}`) })).toContainText('Online & secure', { timeout: 3 * MINUTE })
  await expect(addresses.getByRole('row', { name: new RegExp(`^www\\.${BOUGHT.replaceAll('.', '\\.')}`) })).toContainText('Online & secure')
  // It is taken now, for anyone who searches again.
  const offersAgain = await getJson<{ domain: string; available: boolean }[]>(`/apps/${appId}/domains/search?q=lerato${tail}`)
  expect(offersAgain.find((o) => o.domain === BOUGHT)).toMatchObject({ available: false })

  // The edge's routes, as the platform wrote them from its database.
  const routes = ops<{ host: string; kind: string; to?: string; version?: number }[]>('edge:routes').filter((r) => r.host.includes(tail))
  expect(routes).toEqual(
    expect.arrayContaining([
      { host: OWN_HOST, appId, kind: 'redirect', to: DOMAIN },
      { host: DOMAIN, appId, kind: 'app', version: 3 },
      { host: BOUGHT, appId, kind: 'redirect', to: DOMAIN },
    ]),
  )
})

test('an idle app sleeps, and wakes on the next request', async ({ request }) => {
  test.setTimeout(8 * MINUTE)
  // A call to the app's API keeps its pod awake for a while. The local cluster allows it one minute.
  expect((await request.get(`${DOMAIN_URL}/api/health`)).status()).toBe(200)
  expect(liveReplicas()).toBe('1')
  await expect.poll(liveReplicas, { timeout: 4 * MINUTE, intervals: [5000] }).toBe('0')

  // Asleep, the app's pages still load: they come from storage, not from the pod.
  expect(await (await request.get(DOMAIN_URL)).text()).toContain('<div id="root">')
  expect(liveReplicas()).toBe('0')
  await owner.goto(`/apps/${appId}?view=dashboard&section=overview`)
  await owner.getByRole('group', { name: 'Viewing' }).getByRole('button', { name: 'Online' }).click()
  await expect(panel().getByRole('listitem').filter({ hasText: 'Live app' })).toContainText('Asleep · wakes on the next visit')
  await owner.getByRole('group', { name: 'Environment' }).getByRole('button', { name: 'Test' }).click()

  // The next call wakes it: the request waits for the pod and is answered.
  const woken = await request.get(`${DOMAIN_URL}/api/health`, { timeout: MINUTE })
  expect(woken.status()).toBe(200)
  expect(await woken.json()).toEqual({ ok: true })
  expect(liveReplicas()).toBe('1')
})

test('pausing shows the “taking a break” page, and deleting takes the app offline', async ({ request }) => {
  test.setTimeout(10 * MINUTE)
  await dashboard('settings')
  await panel().getByRole('button', { name: 'Pause' }).click()
  await expect(panel().getByText('The app is paused')).toBeVisible({ timeout: 2 * MINUTE })

  // At every address: the business's own page, with how to reach it.
  for (const url of [DOMAIN_URL, LIVE_URL, `${DOMAIN_URL}/api/health`]) {
    const paused = await request.get(url)
    expect(paused.status()).toBe(503)
    const text = await paused.text()
    expect(text).toContain('We’re taking a short break')
    expect(text).toContain('Lerato Bookings')
    expect(text).toContain('082 555 0142')
    expect(text).toContain('Soshanguve')
  }
  await panel().getByRole('button', { name: 'Resume' }).click()
  await expect(panel().getByText('Pause app')).toBeVisible({ timeout: 3 * MINUTE })
  await expect.poll(async () => (await request.get(`${DOMAIN_URL}/api/health`)).status(), { timeout: 2 * MINUTE }).toBe(200)

  // Delete: the owner types the app's name. It is gone from the studio and from every address at once.
  await panel().getByRole('button', { name: 'Delete', exact: true }).click()
  const confirm = owner.getByRole('dialog', { name: 'Delete Lerato Bookings?' })
  await expect(confirm.getByRole('button', { name: 'Delete app' })).toBeDisabled()
  await confirm.getByLabel('Type the app’s name to confirm').fill('Lerato Bookings')
  await confirm.getByRole('button', { name: 'Delete app' }).click()
  await expect(owner.getByRole('heading', { name: 'No apps yet' })).toBeVisible({ timeout: 5 * MINUTE })
  expect((await owner.request.get(`/api/apps/${appId}/workspace`)).status()).toBe(404)
  const gone = await request.get(LIVE_URL)
  expect(gone.status()).toBe(404)
  expect(await gone.text()).toContain('Nothing here yet')
  expect(ops<{ host: string }[]>('edge:routes').filter((r) => r.host.includes(tail))).toEqual([])
  expect(kubectl('get', 'namespaces', '-o', 'name')).not.toContain(`app-${appId}`)
  // Its data is kept for 30 days, so nothing is purged yet.
  expect(ops('apps:purge')).toEqual({ purged: 0 })
  expect(liveSql('select count(*) from services')).toMatch(/\d/)
})
