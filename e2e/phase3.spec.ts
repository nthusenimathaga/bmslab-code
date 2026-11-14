import { expect, test, type Page } from '@playwright/test'
import { lastMail, newPage, ops, requireScriptedAi, signIn } from './helpers'

/**
 * Phase 3: an invited owner signs in, finishes setup, completes a brief both ways, removes and
 * restores a plan step, and approves the plan; the ledger shows the budgets.
 * Then the three roles, and the safety pre-check.
 *
 * Runs against the local cluster with the fake email driver and the scripted stand-ins for the
 * model, so sign-in codes are read from the platform's message log.
 */

const run = Date.now()
const OWNER = `lerato+${run}@example.co.za`
const VIEWER = `thabo+${run}@example.co.za`
const BUSINESS = "Lerato's Hair Studio"
const ONE_PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/** The plan the page shows, from the API: owners see shares of their building, the builder sizes steps in credits. */
type PlanStep = { key: string; title: string; removed: boolean; estimate: number; budget: number | null }
const planOf = async (page: Page) => {
  const appId = /\/apps\/([^/?]+)/.exec(page.url())![1]!
  return (await (await page.request.get(`/api/apps/${appId}/plan`)).json()) as { total: number; share: number; steps: PlanStep[] }
}
/** The steps as [title, credits]; a removed step has no credits. */
const planSteps = async (page: Page) =>
  (await planOf(page)).steps.map((s) => ({ key: s.key, title: s.title, credits: s.removed ? 0 : (s.budget ?? s.estimate), removed: s.removed }))
const planTotal = async (page: Page) => (await planOf(page)).total

test.describe.configure({ mode: 'serial' })

let owner: Page
let chatAppId = ''

test.beforeAll(async ({ browser }) => {
  requireScriptedAi()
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
  await owner.getByLabel('What you do').fill('Hair salon & barber')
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
  // The building ring is there from the start, with nothing used yet.
  await expect(owner.getByTestId('usage')).toHaveAttribute('aria-label', 'Build usage: 0% used')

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

  await owner.getByRole('link', { name: 'Check summary' }).click()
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

  await owner.getByRole('link', { name: 'Next: Design' }).click()

  await owner.getByRole('button', { name: 'Skip' }).click()
  await expect(owner.getByRole('heading', { name: 'Build Steps' })).toBeVisible()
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
        'Safety checks',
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

test('the owner approves the plan, and each step keeps its budget', async () => {
  // Approve with one step left out, so budgets are seen to follow the plan as approved.
  await owner.getByRole('button', { name: 'Remove Change or cancel' }).click()
  await expect(owner.getByRole('button', { name: 'Restore Change or cancel' })).toBeVisible()
  const total = await planTotal(owner)

  // Approving gives the app its address and its Test and Live environments, which takes a
  // few seconds, then goes straight to the builder, which starts on the first step.
  await owner.getByRole('button', { name: 'Approve & Build' }).click()
  await expect(owner).toHaveURL(new RegExp(`/apps/${chatAppId}(\\?|$)`), { timeout: 60_000 })
  await expect(owner.getByTestId('plan-card')).toContainText('Plan · 0 of 8')

  type Step = { key: string; removed: boolean; estimate: number; budget: number | null }
  const plan = (await (await owner.request.get(`/api/apps/${chatAppId}/plan`)).json()) as { status: string; steps: Step[]; total: number }
  expect(plan.status).toBe('approved')
  expect(plan.total).toBe(total)
  for (const step of plan.steps) expect(step.budget).toBe(step.removed ? null : step.estimate)
  expect(plan.steps.find((s) => s.key === 'change-cancel')?.removed).toBe(true)

  // Approving uses nothing: building counts only what finished steps cost.
  const me = (await (await owner.request.get('/api/me')).json()) as { usage: Record<'day' | 'week' | 'month', { percent: number }>; plan: { state: string } }
  expect(me.plan.state).toBe('trial')
  expect(me.usage.month.percent).toBe(0)

  // An approved brief is locked.
  const edit = await owner.request.post(`/api/apps/${chatAppId}/brief/messages`, {
    headers: { origin: new URL(owner.url()).origin },
    data: { text: 'Add a loyalty card too' },
  })
  expect(edit.status()).toBe(409)

  // An approved plan can no longer be trimmed.
  await owner.goto(`/apps/${chatAppId}/plan`)
  await expect(owner.getByText('Approved! The build steps run in this order.')).toBeVisible()
  await expect(owner.getByRole('button', { name: /^Remove / })).toHaveCount(0)

  await owner.goto('/')
  await expect(owner.getByRole('link', { name: /Lerato App/ })).toContainText(/Building|Starting soon/)

  // Building is the next phase's check. Take the app away so its build does not hold up the queue.
  const apps = (await (await owner.request.get('/api/apps')).json()) as { id: string; slug: string }[]
  expect(ops<{ deleted: boolean }>('app:delete', apps.find((a) => a.id === chatAppId)!.slug).deleted).toBe(true)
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
  await owner.getByRole('link', { name: 'Check summary' }).click()
  await expect(owner.getByRole('heading', { name: 'Lerato App' })).toBeVisible()
  await expect(owner.getByText('Still needed')).toHaveCount(0)
  await expect(owner.getByRole('region', { name: 'Users' })).toContainText('Staff')
  await expect(owner.getByRole('region', { name: 'What it does' })).toContainText('Booking page')

  await owner.getByRole('link', { name: 'Next: Design' }).click()

  await owner.getByRole('button', { name: 'Skip' }).click()
  await expect(owner.getByRole('heading', { name: 'Build Steps' })).toBeVisible()
  // An ordinary salon brief costs what the recipes cost.
  expect(await planTotal(owner)).toBe(420)
  await expect(owner.getByTestId('plan-total')).toContainText('of this month’s build usage')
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

  await owner.getByRole('link', { name: 'Check summary' }).click()
  await owner.getByRole('link', { name: 'Next: Design' }).click()
  await owner.getByRole('button', { name: 'Skip' }).click()
  await expect(owner.getByRole('alert')).toContainText('National Credit Regulator')
  await expect(owner.getByRole('heading', { name: 'Build Steps' })).toHaveCount(0)

  const flags = ops<{ id: string; appId: string; rule: string; status: string }[]>('flag:list')
  const flag = flags.find((f) => f.appId === appId)
  expect(flag).toMatchObject({ rule: 'credit', status: 'open' })

  // Once a person has looked and dismissed the flag, the plan can be made.
  expect(ops<{ dismissed: boolean }>('flag:dismiss', flag!.id)).toEqual({ dismissed: true })
  await owner.getByRole('link', { name: 'Next: Design' }).click()
  await owner.getByRole('button', { name: 'Skip' }).click()
  await expect(owner.getByRole('heading', { name: 'Build Steps' })).toBeVisible()
})

test('a viewer joins the team, sees the apps and can change nothing', async ({ browser }) => {
  await owner.goto('/team')
  await owner.getByRole('button', { name: 'Invite team member' }).click()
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
  await expect(viewer.getByRole('button', { name: 'Invite team member' })).toHaveCount(0)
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
  await owner.getByLabel('Cell number').fill('082 555 0142')
  await owner.getByRole('button', { name: 'Save' }).click()
  await expect(owner.getByText('Saved')).toBeVisible()
  await expect(owner.getByRole('button', { name: 'Account' })).toHaveText('LM')

  // Wait for the tick to be saved before reloading.
  const saved = owner.waitForResponse((res) => res.url().endsWith('/api/me/notifications') && res.request().method() === 'PUT')
  await owner.getByLabel('A build step finishes or fails by SMS').check()
  expect((await saved).status()).toBe(200)
  await owner.reload()
  await expect(owner.getByLabel('A build step finishes or fails by SMS')).toBeChecked()
  await expect(owner.getByLabel('Cell number')).toHaveValue('082 555 0142')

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
  await phone.getByRole('button', { name: 'View my apps' }).click()
  await expect(phone.getByText('Lerato App').first()).toBeVisible()
  await phone.getByRole('button', { name: 'Email me link' }).click()
  await expect(phone.getByText(`Sent to ${OWNER}.`)).toBeVisible()
  expect(lastMail(OWNER)?.subject).toBe('Your link to BMS Lab')
  await context.close()
})
