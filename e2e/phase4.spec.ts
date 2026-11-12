import { expect, test, type Page } from '@playwright/test'
import { lastMail, newPage, ops, pods, requireScriptedAi, signIn } from './helpers'

/**
 * Phase 4: the salon brief becomes a working Test app with no hand edits. A question pauses the
 * build and it resumes after the sandbox is gone. A step forced to fail stops after two attempts
 * and charges nothing. In Plan mode, an attempt to change a file fails.
 * Along the way: a change asked for in chat, undo, version history, device sizes, picking
 * something in the preview, and a step that runs out of credits.
 *
 * Runs against the local cluster with the scripted stand-in for the model, which builds the
 * salon example through the real agent runner. Every build happens in a real sandbox, so the
 * whole check takes about twenty minutes.
 */

const run = Date.now()
const OWNER = `lerato+p4-${run}@example.co.za`
const BUSINESS = "Lerato's Hair Studio"
// A different customer on every run, so earlier runs' sign-in codes never count against this one.
const CUSTOMER_PHONE = `+2782${String(run).slice(-7)}`
const QUESTION = 'Let clients pick “Any stylist” for the earliest time?'
const MINUTE = 60_000

type AppRow = { id: string; name: string; slug: string | null; status: string }
type Version = { n: number; label: string; madeBy: string; current: boolean }
type Entry = { kind: string; amount: number; reason: string | null }

let owner: Page
let salon = { id: '', slug: '' }
let trouble = { id: '', slug: '' }

const getJson = async <T>(path: string) => (await (await owner.request.get(`/api${path}`)).json()) as T
const appRow = async (id: string) => (await getJson<AppRow[]>('/apps')).find((a) => a.id === id)!
const versions = (id: string) => getJson<Version[]>(`/apps/${id}/versions`)
const charges = async () => (await getJson<{ entries: Entry[] }>('/credits')).entries.filter((e) => e.kind === 'charge')

const chat = () => owner.getByTestId('chat')
const cards = (kind: string) => chat().locator(`[data-kind="${kind}"][data-role="assistant"]`)
const planCard = () => owner.getByTestId('plan-card')
const preview = () => owner.frameLocator('iframe[title="Preview"]')

/** Answer the scripted briefing questions and approve the plan they lead to. */
async function briefAndApprove(describe: string, features: string): Promise<{ id: string; slug: string }> {
  await owner.goto('/new')
  await owner.getByLabel('Describe your app').fill(describe)
  await owner.getByRole('button', { name: 'Start' }).click()
  await expect(owner).toHaveURL(/\/apps\/[a-z0-9]+\/brief\/chat$/)
  const id = /\/apps\/([a-z0-9]+)\//.exec(owner.url())![1]!
  const progress = owner.getByTestId('brief-progress')

  await owner.getByRole('checkbox', { name: /^My customers/ }).click()
  await owner.getByRole('button', { name: 'Send answer' }).click()
  await expect(progress).toHaveText('3 of 6')
  await owner.getByLabel('Your answer').fill(features)
  await owner.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(progress).toHaveText('4 of 6')
  await owner.getByRole('radio', { name: /^No payments/ }).click()
  await owner.getByRole('checkbox', { name: /^No messages/ }).click()
  await owner.getByRole('button', { name: 'Send answer' }).click()
  await expect(progress).toHaveText('6 of 6')

  await owner.getByRole('link', { name: 'Check summary' }).click()
  await owner.getByRole('link', { name: 'Next: Design' }).click()
  await owner.getByRole('button', { name: 'Skip' }).click()
  await expect(owner.getByRole('heading', { name: 'Build Steps' })).toBeVisible()
  await owner.getByRole('button', { name: 'Approve & Build' }).click()
  await expect(owner).toHaveURL(new RegExp(`/apps/${id}(\\?|$)`), { timeout: MINUTE })
  const row = await appRow(id)
  expect(row.slug, 'approving gave the app its address').toBeTruthy()
  return { id, slug: row.slug! }
}

/** The newest SMS an app sent to a number, as the message log has it. */
function lastSmsTo(slug: string, phone: string): string {
  const messages = ops<{ channel: string; to: string; body: string }[]>('app:messages', slug, '--limit', '50')
  const message = messages.find((m) => m.channel === 'sms' && m.to === phone)
  if (!message) throw new Error(`The message log has no SMS to ${phone}`)
  return message.body
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async ({ browser }) => {
  requireScriptedAi()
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
  // Each app holds a namespace and a pod; leave the cluster as it was found.
  for (const app of [salon, trouble]) if (app.slug) ops('app:delete', app.slug)
})

test('approving the salon plan gives the app its address and starts building', async () => {
  test.setTimeout(5 * MINUTE)
  salon = await briefAndApprove('A booking app for my hair salon', 'Services and prices, Booking page')

  await expect(planCard()).toContainText('Plan · 0 of 5')
  await expect(planCard()).toContainText('Now: Sign-in')
  // Nothing is built yet, so there is nothing to show.
  await expect(owner.getByText('App not ready yet.')).toBeVisible()
  expect(['queued', 'building']).toContain((await appRow(salon.id)).status)

  // The builder says what it is doing while it works.
  await expect(owner.getByTestId('activity')).toContainText(/Writing|Updating|Sign-in/, { timeout: 4 * MINUTE })
})

test('a question pauses the build, and it resumes after the sandbox is gone', async () => {
  test.setTimeout(15 * MINUTE)
  // Two steps are built before the booking page, and the first of them is a version.
  const question = cards('question')
  await expect(question).toContainText(QUESTION, { timeout: 10 * MINUTE })
  await expect(cards('version').first()).toContainText('Sign-in')
  await expect(cards('version').first()).toContainText('Version 1 · 9 checks passed')
  await expect(planCard()).toContainText('Plan · 2 of 5')
  await expect(planCard()).toContainText('Now: Booking page')

  // The run waits without a sandbox, the apps list says so, and the owner is told by email.
  expect((await appRow(salon.id)).status).toBe('waiting')
  await expect.poll(() => pods('bmslab-sandbox').length, { timeout: 2 * MINUTE }).toBe(0)
  expect(lastMail(OWNER)?.subject).toContain('the builder has a question')
  await owner.goto('/')
  await expect(owner.getByRole('link', { name: /Lerato App/ })).toContainText('Needs your answer')
  await owner.getByRole('link', { name: /Lerato App/ }).click()

  // The answer starts a new sandbox, which carries the same conversation on.
  await cards('question').getByRole('radio', { name: /^Yes, offer/ }).click()
  await expect(cards('question')).toContainText('Yes, offer “Any stylist”')
  await expect.poll(async () => (await appRow(salon.id)).status, { timeout: MINUTE }).toMatch(/queued|building/)
  await expect(cards('version').filter({ hasText: 'Booking page' })).toBeVisible({ timeout: 6 * MINUTE })
})

test('the brief becomes a working Test app', async ({ browser }) => {
  test.setTimeout(15 * MINUTE)
  await expect(planCard()).toContainText('Plan · 5 of 5', { timeout: 8 * MINUTE })
  await expect.poll(async () => (await appRow(salon.id)).status, { timeout: MINUTE }).toBe('ready')
  // Steps that changed the code became versions; every step that passed was charged.
  expect((await versions(salon.id)).map((v) => v.label)).toEqual(['Safety checks', 'Booking page', 'Sign-in'])
  const charged = await charges()
  expect(charged.map((c) => c.reason).sort()).toEqual(['Booking page', 'Owner dashboard', 'Safety checks', 'Services and prices', 'Sign-in'])
  for (const c of charged) expect(c.amount).toBeLessThan(0)
  const { balance } = await getJson<{ balance: number }>('/credits')
  expect(balance).toBe(2000 + charged.reduce((sum, c) => sum + c.amount, 0))
  expect(balance).toBeLessThan(2000)

  // Select: the owner points at something in the preview, and the builder is told what and where it is.
  await expect(preview().getByRole('link', { name: 'Book now' }).first()).toBeVisible({ timeout: MINUTE })
  await owner.getByRole('button', { name: 'Select something in the preview' }).click()
  await preview().getByRole('link', { name: 'Book now' }).first().click()
  await expect(owner.locator('.wk-chat')).toContainText('“Book now”')
  await owner.getByRole('button', { name: 'Remove the selection' }).click()

  // With Select off again the preview is the app, and the address bar follows the owner around it.
  await preview().getByRole('link', { name: 'Book now' }).first().click()
  await expect(owner.locator('.addr .url')).toContainText('/book')

  // Device sizes set the preview's width.
  const frame = owner.getByTestId('preview-frame')
  await owner.getByRole('button', { name: 'Phone' }).click()
  await expect(frame).toHaveCSS('width', '390px')
  await owner.getByRole('button', { name: 'Tablet' }).click()
  await expect(frame).toHaveCSS('width', '820px')
  await owner.getByRole('button', { name: 'Computer' }).click()

  // A customer books on the app itself, signing in with a code from the message log.
  // The Test version is private, so the customer comes in by the app's test link.
  const share = await owner.request.put(`/api/apps/${salon.id}/test-link`, { data: { on: true }, headers: { origin: new URL(owner.url()).origin } })
  const { testLink } = (await share.json()) as { testLink: string }
  expect(testLink).toContain(`https://${salon.slug}.preview.apps.localhost/?t=`)
  const customer = await newPage(browser)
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
  const code = /code is (\d{6})/.exec(lastSmsTo(salon.slug, CUSTOMER_PHONE))![1]!
  await customer.getByRole('textbox', { name: 'Digit 1 of 6' }).pressSequentially(code)
  await customer.getByLabel('Your name').fill('Thandi Mokoena')
  await customer.getByRole('button', { name: 'Continue' }).click()
  await customer.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(customer.getByRole('heading', { name: "You're booked" })).toBeVisible()
  expect(lastSmsTo(salon.slug, CUSTOMER_PHONE)).toContain("You're booked: Cut and style with Zanele")
  await customer.context().close()
})

test('in Plan mode, an attempt to change a file fails', async () => {
  test.setTimeout(8 * MINUTE)
  await owner.getByRole('radio', { name: 'Plan' }).click()
  await expect(owner.getByText('Plan mode answers questions and changes nothing.')).toBeVisible()
  await owner.getByLabel('Message').fill('How many bookings do I have?')
  await owner.getByRole('button', { name: 'Send' }).click()

  // The stand-in tries to write a file before it answers. The write is refused, and the answer
  // comes from the Test database, where the customer's booking is.
  const answer = cards('text').filter({ hasText: 'Answered from your data · nothing changed' })
  await expect(answer).toBeVisible({ timeout: 5 * MINUTE })
  await expect(answer).toContainText('Writing a file was refused')
  await expect(answer).toContainText(/No such tool available: Write|Plan mode changes nothing/)
  await expect(answer).toContainText('[{"bookings":1}]')
  expect((await versions(salon.id)).length).toBe(3)
  expect((await charges()).some((c) => c.reason === 'How many bookings do I have?')).toBe(true)
})

test('a change asked for in chat becomes a version, and Undo takes it back', async () => {
  test.setTimeout(12 * MINUTE)
  await owner.getByRole('radio', { name: 'Build' }).click()
  await owner.getByLabel('Message').fill('Make the buttons pink like the sign outside.')
  await owner.getByRole('button', { name: 'Send' }).click()
  const colours = cards('version').filter({ hasText: 'Colours' })
  await expect(colours).toContainText('Version 4', { timeout: 5 * MINUTE })
  await expect(cards('text').filter({ hasText: 'The pink is now a little deeper' })).toBeVisible()

  // Undo is on the newest version only, and makes a new version from the one before it.
  await expect(cards('version').filter({ hasText: 'Version 3 ' }).getByRole('button', { name: 'Restore' })).toBeVisible()
  await colours.getByRole('button', { name: 'Undo' }).click()
  await expect(cards('version').filter({ hasText: 'Version 3 restored' })).toContainText('Version 5', { timeout: 5 * MINUTE })
  const all = await versions(salon.id)
  expect(all.map((v) => v.n)).toEqual([5, 4, 3, 2, 1])
  expect(all[0]).toMatchObject({ madeBy: 'owner', current: true })
})

test('history shows an old version before restoring it', async () => {
  test.setTimeout(5 * MINUTE)
  await owner.getByRole('button', { name: 'More publish options' }).click()
  await owner.getByRole('menuitem', { name: 'Restore' }).click()
  await expect(owner.getByTestId('version-row')).toHaveCount(5)
  await expect(owner.locator('[data-testid="version-row"][data-version="5"]')).toContainText('Current')

  await owner.locator('[data-testid="version-row"][data-version="1"]').click()
  await expect(owner.locator('iframe[title="Preview"]')).toHaveAttribute('src', new RegExp(`${salon.slug}--v\\.preview\\.`), { timeout: 3 * MINUTE })
  await expect(preview().getByRole('link', { name: 'Book now' }).first()).toBeVisible({ timeout: MINUTE })
  await expect(owner.getByText('Restoring makes a new version from the old one. Nothing is lost.')).toBeVisible()
  await owner.getByRole('link', { name: 'Close' }).click()
  await expect(owner).toHaveURL(new RegExp(`/apps/${salon.id}(\\?|$)`))
})

test('a step that needs more credits pauses and asks', async () => {
  test.setTimeout(12 * MINUTE)
  trouble = await briefAndApprove('An app to try the builder on', 'Over budget, Fail the checks')
  await expect(planCard()).toContainText('Plan · 0 of 5')

  const overrun = cards('overrun')
  await expect(overrun).toContainText('Over budget needs more credits', { timeout: 8 * MINUTE })
  expect((await appRow(trouble.id)).status).toBe('paused')
  await expect.poll(() => pods('bmslab-sandbox').length, { timeout: 2 * MINUTE }).toBe(0)

  await overrun.getByRole('button', { name: 'Decide' }).click()
  const dialog = owner.getByRole('dialog')
  await expect(dialog.getByText('Planned for this step')).toBeVisible()
  await expect(dialog.locator('.facts')).toContainText('50')
  await dialog.getByRole('radio', { name: /^Keep it simple/ }).click()
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await expect(overrun).toContainText('You chose to keep it simple')
})

test('a step forced to fail stops after two attempts and charges nothing', async () => {
  test.setTimeout(12 * MINUTE)
  const failed = cards('failed')
  await expect(failed).toContainText('Fail the checks didn’t pass its checks', { timeout: 9 * MINUTE })
  await expect(failed).toContainText('No credits were used for the failed attempts.')
  await expect(planCard()).toContainText('Fail the checks stopped')
  expect((await appRow(trouble.id)).status).toBe('attention')

  // Two attempts, each stopped at the type check; the builder says what went wrong.
  await failed.getByRole('button', { name: 'See details' }).click()
  const dialog = owner.getByRole('dialog')
  await expect(dialog).toContainText('did not pass the type check, twice')
  await expect(dialog.locator('.gates li').first()).toContainText('Code check')
  await expect(dialog.locator('.gates li').first()).toContainText('Failed')
  await expect(dialog.locator('.out')).toContainText('broken.ts')
  await dialog.getByRole('button', { name: 'Close' }).click()
  const events = ops<{ type: string; data: { attempt?: number } }[]>('run:events', trouble.id, '--limit', '60')
  expect(events.filter((e) => e.type === 'checks').map((e) => e.data.attempt).slice(0, 2).sort()).toEqual([1, 2])

  // The step that ran over was finished and charged; the failed one was not, and the last
  // working version is still the one in Test.
  const reasons = (await charges()).map((c) => c.reason)
  expect(reasons).toContain('Over budget')
  expect(reasons).not.toContain('Fail the checks')
  expect((await versions(trouble.id)).map((v) => v.label)).toEqual(['Sign-in'])
  await expect(preview().getByRole('link', { name: 'Book now' }).first()).toBeVisible({ timeout: MINUTE })

  // The steps after it wait.
  await expect(planCard()).toContainText('Plan · 2 of 5')
  await expect(failed.getByRole('button', { name: 'Try again' })).toBeVisible()
})
