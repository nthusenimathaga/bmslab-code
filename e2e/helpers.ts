import { execFileSync } from 'node:child_process'
import { expect, type Browser, type Page } from '@playwright/test'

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

export const newPage = async (browser: Browser) => (await browser.newContext({ ignoreHTTPSErrors: true })).newPage()

/** Running pods in a namespace, by name. */
export const pods = (namespace: string) => kubectl('-n', namespace, 'get', 'pods', '--no-headers', '-o', 'custom-columns=:metadata.name').split('\n').filter(Boolean)
