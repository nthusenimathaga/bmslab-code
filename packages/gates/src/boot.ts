import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TEST_AUTH_SECRET } from './fake-gateway'

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Start the built bundle on the same runner a pod uses, with Test-style settings,
 * and check what a visitor and Kubernetes would check: health, the API, the web app.
 */
export async function bootCheck(options: {
  appDir: string
  databaseUrl: string
  gatewayUrl: string
}): Promise<{ ok: boolean; output: string }> {
  const port = await freePort()
  const runner = fileURLToPath(import.meta.resolve('@bms/app-runner'))
  const tsx = fileURLToPath(import.meta.resolve('tsx/cli'))
  const child = spawn(process.execPath, [tsx, runner], {
    env: {
      ...process.env,
      PORT: String(port),
      BUNDLE_DIR: join(options.appDir, '.bundle'),
      DATABASE_URL: options.databaseUrl,
      GATEWAY_URL: options.gatewayUrl,
      GATEWAY_TOKEN: 'boot-check',
      AUTH_SECRET: TEST_AUTH_SECRET,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (chunk) => (log += chunk))
  child.stderr.on('data', (chunk) => (log += chunk))
  const exited = new Promise<number | null>((resolve) => child.on('close', resolve))

  const base = `http://127.0.0.1:${port}`
  const fail = (reason: string) => ({ ok: false, output: `${reason}\n${log.trim()}`.trim() })
  try {
    // Wait for the process to answer, or to give up.
    let up = false
    for (let i = 0; i < 150 && !up; i++) {
      if (child.exitCode !== null) return fail('The app stopped while starting.')
      up = await fetch(`${base}/healthz`).then((r) => r.ok, () => false)
      if (!up) await sleep(200)
    }
    if (!up) return fail('The app did not answer its health check within 30 seconds.')

    const health = await fetch(`${base}/api/health`)
    if (!health.ok) return fail(`GET /api/health answered ${health.status}: ${await health.text()}`)

    const page = await fetch(`${base}/`)
    const html = await page.text()
    if (!page.ok || !html.includes('id="root"')) return fail(`GET / did not return the web app (status ${page.status}).`)

    const deep = await fetch(`${base}/some/page/in/the/app`)
    if (!deep.ok) return fail(`A page address inside the app answered ${deep.status} instead of the web app.`)

    const missing = await fetch(`${base}/api/no-such-route`)
    if (missing.status !== 404) return fail(`An unknown API route answered ${missing.status} instead of 404.`)

    return { ok: true, output: '' }
  } finally {
    child.kill('SIGTERM')
    await Promise.race([exited, sleep(3000)])
    if (child.exitCode === null) child.kill('SIGKILL')
  }
}
