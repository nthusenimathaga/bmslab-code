import { execFileSync } from 'node:child_process'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Phase 3: an invited owner signs in, finishes setup, completes a brief both ways, removes and
 * restores a plan step, and approves the plan; the ledger shows the budgets.
 * Then the three roles, and the safety pre-check.
 *
 * Runs against the local cluster with the fake email driver and the scripted briefing agent,
 * so sign-in codes are read from the platform's message log.
 */

const run = Date.now()
const OWNER = `lerato+${run}@example.co.za`
const VIEWER = `thabo+${run}@example.co.za`
const BUSINESS = "Lerato's Hair Studio"
const ONE_PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/** Run an operator command in the API pod and read its JSON answer. */
function ops<T>(...args: string[]): T {
  const out = execFileSync(
    'kubectl',
    ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', 'deployment/api', '--', 'node', 'api/ops.cjs', ...args],
    { encoding: 'utf8' },
  )
  return JSON.parse(out) as T
}

const lastMail = (to: string) => ops<{ subject: string; body: string } | null>('mail:last', to)

/** Sign in through the sign-in page, reading the emailed code from the message log. */
async function signIn(page: Page, email: string, inviteCode?: string) {
  await page.goto('/signin')
  await page.getByLabel('Email').fill(email)
  if (inviteCode) await page.getByLabel('Invite code').fill(inviteCode)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  const code = /^(\d{6}) /.exec(lastMail(email)?.subject ?? '')?.[1]
  expect(code, 'a sign-in code was emailed').toBeTruthy()
  await page.getByLabel('Code').fill(code!)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const newPage = async (browser: Browser) => (await browser.newContext({ ignoreHTTPSErrors: true })).newPage()

/** The plan page's steps as [title, credits]; a removed step has no credits. */
const planSteps = (page: Page) =>
  page.locator('ol.steps li').evaluateAll((rows) =>
    rows.map((row) => ({
      key: row.getAttribute('data-step')!,
      title: row.querySelector('b')!.textContent!,
      credits: Number(row.querySelector('.cr')!.textContent) || 0,
      removed: row.classList.contains('off'),
    })),
  )
const planTotal = async (page: Page) => Number((await page.getByTestId('plan-total').textContent())!.replace(/\D/g, ''))

test.describe.configure({ mode: 'serial' })

let owner: Page
let chatAppId = ''

test.beforeAll(async ({ browser }) => {
  const driver = execFileSync('kubectl', ['--context', 'k3d-bmslab', '-n', 'bmslab', 'exec', 'deployment/api', '--', 'printenv', 'AI_DRIVER'], {
    encoding: 'utf8',
  }).trim()
  if (driver !== 'fake') {
    throw new Error(
      `This check needs the scripted briefing agent, but AI_DRIVER is "${driver}". Remove the AI_DRIVER line from deploy/overlays/local/secrets.env and run "make deploy ENV=local".`,
    )
  }
  owner = await newPage(browser)
})

test('nobody gets in without an invite', async () => {
  await owner.goto('/signin')
  await owner.getByLabel('Email').fill(OWNER)
  await owner.getByRole('button', { name: 'Continue' }).click()
  await expect(owner.getByRole('alert')).toContainText('invite only')

  await owner.getByLabel('Invite code').fill('BMS-AAAA-AAAA')
  await owner.getByRole('button', { name: 'Continue' }).click()
  await expect(owner.getByRole('alert')).toContainText('don’t know that invite code')
})

test('an invited owner signs in and finishes setup', async () => {
  const invite = ops<{ code: string }>('invite:create', '--email', OWNER, '--business', BUSINESS)
  expect(invite.code).toMatch(/^BMS-[A-Z2-9]{4}-[A-Z2-9]{4}$/)

  await signIn(owner, OWNER, invite.code)
  await expect(owner.getByRole('heading', { name: 'Tell us about your business' })).toBeVisible()
  await expect(owner.getByLabel('Business name')).toHaveValue(BUSINESS)
  await owner.getByLabel('What you do').selectOption('Hair and beauty')
  await owner.getByLabel('Town or city').fill('Soshanguve')

  // A number that is not valid for the country is caught before anything is saved.
  await owner.getByLabel('Business phone').fill('12 345')
  await owner.getByRole('checkbox').check()
  await owner.getByRole('button', { name: 'Continue' }).click()
  await expect(owner.getByRole('alert')).toContainText('phone number')
  await owner.getByLabel('Business phone').fill('82 555 0142')
  await owner.getByRole('button', { name: 'Continue' }).click()

  await expect(owner.getByRole('heading', { name: 'No apps yet' })).toBeVisible()
  await expect(owner.getByText(BUSINESS)).toBeVisible()
  // The month's allowance is there from the start.
  await expect(owner.getByTestId('credits')).toHaveText('2,000 credits')

  // The invite is used up.
  const again = await owner.request.post('/api/auth/start', {
    headers: { origin: new URL(owner.url()).origin },
    data: { email: `someone-else+${run}@example.co.za`, inviteCode: invite.code },
  })
  expect(again.status()).toBe(403)
})

test('the owner completes a brief in chat', async () => {
  await owner.getByRole('link', { name: 'Bookings with deposits' }).click()
  await expect(owner.getByLabel('Describe your app')).toHaveValue('Bookings with deposits')
  await owner.getByLabel('Describe your app').fill('A booking app for my hair salon where clients pay a deposit')
  // A photo of the price list goes along with the first message.
  await owner.locator('input[type=file]').setInputFiles({ name: 'price-list.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG })
  await owner.getByRole('button', { name: 'Start' }).click()

  await expect(owner).toHaveURL(/\/apps\/[a-z0-9]+\/brief\/chat$/)
  chatAppId = /\/apps\/([a-z0-9]+)\//.exec(owner.url())![1]!
  await expect(owner.getByText('Attached: price-list.png')).toBeVisible()
  const progress = owner.getByTestId('brief-progress')
  await expect(progress).toHaveText('2 of 6')

  // A question that allows several answers: tick the cards, then send.
  await expect(owner.getByText('Who will use it?')).toBeVisible()
  await owner.getByRole('checkbox', { name: /^My customers/ }).click()
  await owner.getByRole('checkbox', { name: /^My staff/ }).click()
  await owner.getByRole('button', { name: 'Send answer' }).click()
  await expect(progress).toHaveText('3 of 6')

  // A question only the owner can answer: type it.
  await owner.getByLabel('Your answer').fill('Services and prices, Staff calendars, Booking page, Deposits, SMS reminders')
  await owner.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(progress).toHaveText('4 of 6')

  // A question with one answer: picking a card answers it.
  await expect(owner.getByText('Should people pay inside the app?')).toBeVisible()
  await expect(owner.getByText('Payments go straight to your own account.')).toBeVisible()
  await owner.getByRole('radio', { name: /^PayFast/ }).click()
  await owner.getByRole('checkbox', { name: /^SMS/ }).click()
  await owner.getByRole('button', { name: 'Send answer' }).click()
  await expect(progress).toHaveText('6 of 6')

  await owner.getByRole('link', { name: 'Review brief' }).click()
  await expect(owner.getByRole('heading', { name: 'Lerato App' })).toBeVisible()
  await expect(owner.getByRole('region', { name: 'Users' })).toContainText('Customers')
  const services = owner.getByRole('region', { name: 'Services' })
  await expect(services).toContainText('PayFast, your own account')
  await expect(services).toContainText('Reminders and updates')

  // Edit on the summary changes the same brief.
  const does = owner.getByRole('region', { name: 'What it does' })
  await does.getByRole('button', { name: 'Edit' }).click()
  await does.getByRole('button', { name: 'Add something it does' }).click()
  await does.getByPlaceholder('Name').last().fill('Change or cancel')
  await does.getByPlaceholder('What happens').last().fill('Up to 24 hours before')
  await does.getByRole('button', { name: 'Save' }).click()
  await expect(does).toContainText('Up to 24 hours before')

  await owner.getByRole('button', { name: 'Create plan' }).click()
  await expect(owner.getByRole('heading', { name: 'Build plan' })).toBeVisible()
  const steps = await planSteps(owner)
  expect(steps.map((s) => s.title)).toEqual([
    'Sign-in',
    'Services and prices',
    'Staff calendars',
    'Booking page',
    'Deposits',
    'SMS reminders',
    'Change or cancel',
    'Owner dashboard',
    'Checks',
  ])
  expect(await planTotal(owner)).toBe(steps.reduce((sum, s) => sum + s.credits, 0))
})

test('the owner removes and restores a plan step', async () => {
  const before = await planTotal(owner)
  const reminders = (await planSteps(owner)).find((s) => s.key === 'sms-reminders')!

  // A step others are built on stays, and the plan says which step needs it.
  await owner.getByRole('button', { name: 'Remove Booking page' }).click()
  await expect(owner.getByRole('alert')).toContainText('Deposits, SMS reminders and Change or cancel need Booking page')
  expect(await planTotal(owner)).toBe(before)

  // Sign-in and Checks cannot be removed at all.
  await expect(owner.getByRole('button', { name: 'Remove Sign-in' })).toHaveCount(0)
  await expect(owner.getByRole('button', { name: 'Remove Checks' })).toHaveCount(0)

  await owner.getByRole('button', { name: 'Remove SMS reminders' }).click()
  await expect(owner.getByRole('button', { name: 'Restore SMS reminders' })).toBeVisible()
  expect(await planTotal(owner)).toBe(before - reminders.credits)

  await owner.getByRole('button', { name: 'Restore SMS reminders' }).click()
  await expect(owner.getByRole('button', { name: 'Remove SMS reminders' })).toBeVisible()
  expect(await planTotal(owner)).toBe(before)
})

test('the owner approves the plan, and the ledger shows the budgets', async () => {
  // Approve with one step left out, so budgets are seen to follow the plan as approved.
  await owner.getByRole('button', { name: 'Remove Change or cancel' }).click()
  await expect(owner.getByRole('button', { name: 'Restore Change or cancel' })).toBeVisible()
  const total = await planTotal(owner)

  await owner.getByRole('button', { name: 'Approve and build' }).click()
  await expect(owner.getByText('Approved. Each step has its credit budget.')).toBeVisible()
  await expect(owner.getByRole('button', { name: /^Remove / })).toHaveCount(0)

  type Step = { key: string; removed: boolean; estimate: number; budget: number | null }
  const plan = (await (await owner.request.get(`/api/apps/${chatAppId}/plan`)).json()) as { status: string; steps: Step[]; total: number }
  expect(plan.status).toBe('approved')
  expect(plan.total).toBe(total)
  for (const step of plan.steps) expect(step.budget).toBe(step.removed ? null : step.estimate)
  expect(plan.steps.find((s) => s.key === 'change-cancel')?.removed).toBe(true)

  type Entry = { kind: string; amount: number; period: string | null }
  const ledger = (await (await owner.request.get('/api/credits')).json()) as { balance: number; period: string; resetsOn: string; entries: Entry[] }
  expect(ledger.balance).toBe(2000)
  expect(ledger.entries).toEqual([expect.objectContaining({ kind: 'allowance', amount: 2000, period: ledger.period })])
  expect(ledger.resetsOn).toMatch(/^\d{4}-\d{2}-01$/)
  // Budgets fit inside what the workspace has.
  expect(total).toBeLessThanOrEqual(ledger.balance)

  // An approved brief is locked.
  const edit = await owner.request.post(`/api/apps/${chatAppId}/brief/messages`, {
    headers: { origin: new URL(owner.url()).origin },
    data: { text: 'Add a loyalty card too' },
  })
  expect(edit.status()).toBe(409)

  await owner.getByRole('link', { name: 'Back to your apps' }).click()
  await expect(owner.getByRole('link', { name: /Lerato App/ })).toContainText('Plan approved')
})

test('the owner completes a brief one question at a time', async () => {
  await owner.getByRole('link', { name: 'New app' }).click()
  await owner.getByRole('button', { name: /Let us ask you a few questions/ }).click()

  const next = () => owner.getByRole('button', { name: 'Continue' }).click()
  const asked = (question: string | RegExp) => expect(owner.getByRole('heading', { name: question })).toBeVisible()

  // It opens with a free question, then asks the rest with cards to tick.
  await asked('What business do you run?')
  await expect(owner.getByText('or what innovative idea do you have in mind?')).toBeVisible()
  await expect(owner.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await owner.getByLabel('Your answer').fill('A hair salon. Clients should book online and pay a deposit')
  await next()

  await asked('Who will use it?')
  await owner.getByRole('checkbox', { name: /^My customers/ }).click()
  await owner.getByRole('checkbox', { name: /^My staff/ }).click()
  await next()

  await asked(/main things it must do/)
  await owner.getByLabel('Your answer').fill('Services and prices, Staff calendars, Booking page, Deposits, SMS reminders, Change or cancel')
  await next()

  await asked('Should people pay inside the app?')
  await owner.getByRole('radio', { name: /^PayFast/ }).click()
  await next()

  await asked('Should it send messages to your customers?')
  await owner.getByRole('checkbox', { name: /^SMS/ }).click()
  await next()

  // The same brief as the chat fills in, and the same conversation behind it.
  await asked(/That’s everything I need/)
  await owner.getByRole('link', { name: 'Review brief' }).click()
  await expect(owner.getByRole('heading', { name: 'Lerato App' })).toBeVisible()
  await expect(owner.getByText('Still needed')).toHaveCount(0)
  await expect(owner.getByRole('region', { name: 'Users' })).toContainText('Staff')
  await expect(owner.getByRole('region', { name: 'What it does' })).toContainText('Booking page')

  await owner.getByRole('button', { name: 'Create plan' }).click()
  await expect(owner.getByRole('heading', { name: 'Build plan' })).toBeVisible()
  // An ordinary salon brief costs what the recipes cost.
  expect(await planTotal(owner)).toBe(420)
  expect((await planSteps(owner)).find((s) => s.key === 'deposits')).toMatchObject({ title: 'Deposits', credits: 65 })
})

test('a brief for something that needs a licence is stopped before planning', async () => {
  await owner.goto('/new')
  await owner.getByLabel('Describe your app').fill('Track the cash loans I give to people in my area and what they owe')
  await owner.getByRole('button', { name: 'Start' }).click()
  await expect(owner).toHaveURL(/\/brief\/chat$/)
  const appId = /\/apps\/([a-z0-9]+)\//.exec(owner.url())![1]!

  const say = async (text: string) => {
    await owner.getByLabel('Your answer').fill(text)
    await owner.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(owner.getByLabel('BMS Lab is typing')).toHaveCount(0)
  }
  // A whole sentence where a list of roles was expected is still taken.
  await say('Me, and the people in my area who borrow money from me every month and pay it back with interest')
  await say('Borrowers, loans, repayments')
  await owner.getByRole('radio', { name: /^No payments/ }).click()
  await owner.getByRole('checkbox', { name: /^No messages/ }).click()
  await owner.getByRole('button', { name: 'Send answer' }).click()
  await expect(owner.getByTestId('brief-progress')).toHaveText('6 of 6')

  await owner.getByRole('link', { name: 'Review brief' }).click()
  await owner.getByRole('button', { name: 'Create plan' }).click()
  await expect(owner.getByRole('alert')).toContainText('National Credit Regulator')
  await expect(owner.getByRole('heading', { name: 'Build plan' })).toHaveCount(0)

  const flags = ops<{ id: string; appId: string; rule: string; status: string }[]>('flag:list')
  const flag = flags.find((f) => f.appId === appId)
  expect(flag).toMatchObject({ rule: 'credit', status: 'open' })

  // Once a person has looked and dismissed the flag, the plan can be made.
  expect(ops<{ dismissed: boolean }>('flag:dismiss', flag!.id)).toEqual({ dismissed: true })
  await owner.getByRole('button', { name: 'Create plan' }).click()
  await expect(owner.getByRole('heading', { name: 'Build plan' })).toBeVisible()
})

test('a viewer joins the team, sees the apps and can change nothing', async ({ browser }) => {
  await owner.goto('/team')
  await owner.getByRole('button', { name: 'Invite someone' }).click()
  const dialog = owner.getByRole('dialog', { name: 'Invite someone to your team' })
  await dialog.getByLabel('Email').fill(VIEWER)
  // Each role is a card that says what it allows.
  await expect(dialog.getByRole('radio', { name: /^Editor/ })).toBeChecked()
  await expect(dialog.getByRole('radio', { name: /^Viewer/ })).toContainText('See apps and data, change nothing')
  await dialog.getByRole('radio', { name: /^Viewer/ }).click()
  await dialog.getByRole('button', { name: 'Send invite' }).click()
  await expect(dialog).toBeHidden()
  await expect(owner.getByText(`Invite sent to ${VIEWER}.`)).toBeVisible()
  await expect(owner.getByRole('row', { name: /Invite sent/ })).toContainText('Pending')

  const inviteCode = /BMS-[A-Z2-9]{4}-[A-Z2-9]{4}/.exec(lastMail(VIEWER)?.body ?? '')?.[0]
  expect(inviteCode, 'the invite email carries the code').toBeTruthy()

  const viewer = await newPage(browser)
  await signIn(viewer, VIEWER, inviteCode)
  // A team member has no business to describe, only the terms to accept.
  await expect(viewer.getByRole('heading', { name: `Welcome to ${BUSINESS}` })).toBeVisible()
  await viewer.getByRole('checkbox').check()
  await viewer.getByRole('button', { name: 'Continue' }).click()

  await expect(viewer.getByRole('heading', { name: 'Apps', exact: true })).toBeVisible()
  await expect(viewer.getByRole('link', { name: /Lerato App/ }).first()).toBeVisible()
  await expect(viewer.getByRole('link', { name: 'New app' })).toHaveCount(0)

  const origin = { origin: new URL(viewer.url()).origin }
  expect((await viewer.request.post('/api/apps', { headers: origin })).status()).toBe(403)
  expect((await viewer.request.post('/api/team/invites', { headers: origin, data: { email: 'x@example.co.za', role: 'owner' } })).status()).toBe(403)
  expect((await viewer.request.post(`/api/apps/${chatAppId}/plan/steps/deposits`, { headers: origin, data: { removed: true } })).status()).toBe(403)

  await viewer.goto('/team')
  await expect(viewer.getByRole('button', { name: 'Invite someone' })).toHaveCount(0)
  await expect(viewer.getByRole('row', { name: new RegExp(VIEWER.replace('+', '\\+')) })).toContainText('You')

  // The owner makes them an editor, and now they can start an app.
  await owner.reload()
  await owner.getByLabel(new RegExp(`Role for .*${VIEWER.split('+')[0]}`)).selectOption('editor')
  await expect(owner.getByRole('alert')).toHaveCount(0)
  await expect.poll(async () => (await viewer.request.post('/api/apps', { headers: origin })).status()).toBe(200)

  // Removed from the team, they are left with no workspace.
  await owner.getByRole('row', { name: new RegExp(VIEWER.replace('+', '\\+')) }).getByRole('button', { name: 'Remove' }).click()
  await expect(owner.getByRole('row', { name: new RegExp(VIEWER.replace('+', '\\+')) })).toHaveCount(0)
  expect((await viewer.request.get('/api/apps')).status()).toBe(403)
  await viewer.goto('/')
  await expect(viewer.getByRole('alert')).toContainText('not part of a workspace')
  await viewer.context().close()
})

test('the account page saves a profile and signs other browsers out', async ({ browser }) => {
  // A second browser for the same person, signed in without an invite this time.
  const other = await newPage(browser)
  await signIn(other, OWNER)
  await expect(other.getByRole('heading', { name: 'Apps', exact: true })).toBeVisible()

  await owner.goto('/account')
  await owner.getByLabel('Name').fill('Lerato Mokoena')
  await owner.getByLabel('Mobile').fill('082 555 0142')
  await owner.getByRole('button', { name: 'Save' }).click()
  await expect(owner.getByText('Saved')).toBeVisible()
  await expect(owner.getByRole('link', { name: 'Account' })).toHaveText('LM')

  // Wait for the tick to be saved before reloading.
  const saved = owner.waitForResponse((res) => res.url().endsWith('/api/me/notifications') && res.request().method() === 'PUT')
  await owner.getByLabel('A build step finishes or fails by SMS').check()
  expect((await saved).status()).toBe(200)
  await owner.reload()
  await expect(owner.getByLabel('A build step finishes or fails by SMS')).toBeChecked()
  await expect(owner.getByLabel('Mobile')).toHaveValue('082 555 0142')

  await expect(owner.getByRole('list').filter({ hasText: 'This device' }).getByRole('listitem')).toHaveCount(2)
  await owner.getByRole('button', { name: 'Sign out everywhere' }).click()
  await expect(owner.getByRole('list').filter({ hasText: 'This device' }).getByRole('listitem')).toHaveCount(1)
  expect((await other.request.get('/api/me')).status()).toBe(401)
  expect((await owner.request.get('/api/me')).status()).toBe(200)
  await other.context().close()
})

test('a phone gets the notice instead of the builder', async ({ browser }) => {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } })
  const phone = await context.newPage()
  await signIn(phone, OWNER)
  await expect(phone.getByRole('heading', { name: 'Building works best on a computer' })).toBeVisible()
  await phone.getByRole('button', { name: 'Check on my apps' }).click()
  await expect(phone.getByText('Lerato App').first()).toBeVisible()
  await phone.getByRole('button', { name: 'Email me the link' }).click()
  await expect(phone.getByText(`Sent to ${OWNER}.`)).toBeVisible()
  expect(lastMail(OWNER)?.subject).toBe('Your link to BMS Lab')
  await context.close()
})
