import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { expect, type Browser, type Page } from '@playwright/test'
import { totpCode } from '../packages/shared/src/totp'

/** What the phase checks share: operator commands, the platform's recorded mail, and signing in. */

const kubectl = (...args: string[]) => execFileSync('kubectl', ['--context', 'k3d-bmslab', ...args], { encoding: 'utf8' })

/** Run an operator command in the API pod and read its JSON answer. */
export function ops<T>(...args: string[]): T {
  return JSON.parse(kubectl('-n', 'bmslab', 'exec', 'deployment/api', '--', 'node', 'api/ops.cjs', ...args)) as T
}

export const lastMail = (to: string) => ops<{ subject: string; body: string } | null>('mail:last', to)

/** The checks never depend on a model's wording, so they need the scripted stand-ins. */
export function requireScriptedAi() {
  const driver = kubectl('-n', 'bmslab', 'exec', 'deployment/api', '--', 'printenv', 'AI_DRIVER').trim()
  if (driver !== 'fake') {
    throw new Error(
      `This check needs the scripted stand-ins for the model, but AI_DRIVER is "${driver}". Remove the AI_DRIVER line from deploy/overlays/local/secrets.env and run "make deploy ENV=local".`,
    )
  }
}

/** Sign in through the sign-in page, reading the emailed code from the message log. */
export async function signIn(page: Page, email: string, inviteCode?: string) {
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

/**
 * Open the admin console as someone on the BMS Lab team. The first time, the page shows the
 * key for an authenticator app; the check plays that app and types the code it would show.
 * Gives back the key, for a check that signs in again later.
 */
export async function openAdmin(page: Page, secret?: string): Promise<string> {
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: /Set up your second factor|Enter your code|Overview/ })).toBeVisible()
  if (await page.getByRole('heading', { name: 'Overview' }).isVisible()) return secret ?? ''
  const key = secret ?? (await page.getByTestId('totp-secret').textContent())!
  await page.getByRole('textbox', { name: 'Code' }).fill(totpCode(key))
  await page.getByRole('button', { name: 'Open the admin console' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  return key
}

/** Save the app's privacy notice as it was drafted, which Publish asks for. */
export async function savePrivacyNotice(owner: Page, appId: string) {
  const headers = { origin: new URL(owner.url()).origin }
  const settings = (await (await owner.request.get(`/api/apps/${appId}/dashboard/settings`)).json()) as { privacy: { notice: string } }
  const saved = await owner.request.put(`/api/apps/${appId}/dashboard/privacy`, { headers, data: { notice: settings.privacy.notice } })
  expect(saved.status()).toBe(200)
}

export const newPage = async (browser: Browser) => (await browser.newContext({ ignoreHTTPSErrors: true })).newPage()

/** Running pods in a namespace, by name. */
export const pods = (namespace: string) => kubectl('-n', namespace, 'get', 'pods', '--no-headers', '-o', 'custom-columns=:metadata.name').split('\n').filter(Boolean)

// ---------------------------------------------------------------------------------------
// PayFast, as the local cluster sees it. PayFast cannot call into this machine, so a check
// plays its notifications in by hand, signed exactly the way PayFast signs them.

/** PayFast's published sandbox keys: a business's Test keys, and what the local platform bills with. */
export const SANDBOX = { merchantId: '10000100', merchantKey: '46f0cd694581a', passphrase: 'jt7NOE43FZPn' }

/** PHP's urlencode, which is how PayFast encodes what it signs. */
export const php = (value: string) => encodeURIComponent(value).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, '+')
export const md5 = (text: string) => createHash('md5').update(text).digest('hex')

/** How a notification is posted. */
export const asForm = { 'content-type': 'application/x-www-form-urlencoded' }

/**
 * A payment notification as PayFast posts it for one of our payment or invoice ids: every
 * field in order, then an MD5 over them with the passphrase last. Signed with another
 * passphrase, it is what someone without the business's keys could make.
 */
export function payfastNotification(reference: string, amount: string, more: [string, string][] = [], passphrase = SANDBOX.passphrase): string {
  const fields: [string, string][] = [
    ['m_payment_id', reference],
    ['pf_payment_id', `${Date.now()}`.slice(-9)],
    ['payment_status', 'COMPLETE'],
    ['item_name', 'Payment'],
    ['item_description', ''],
    ['amount_gross', amount],
    ['amount_fee', '-2.30'],
    ['amount_net', (Number(amount) - 2.3).toFixed(2)],
    ['name_first', 'Thandi'],
    ['name_last', 'Nkosi'],
    ['email_address', 'thandi@example.co.za'],
    ['merchant_id', SANDBOX.merchantId],
    ...more,
  ]
  const body = fields.map(([key, value]) => `${key}=${php(value)}`).join('&')
  return `${body}&signature=${md5(`${body}&passphrase=${php(passphrase)}`)}`
}
