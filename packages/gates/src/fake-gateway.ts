import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/** What an app's sign-in is given as its secret while its tests and boot check run. Protects nothing real. */
export const TEST_AUTH_SECRET = 'build-gates-only-0f3b9c2e7a514d68b1c0e9f2a7d4'

type Message = { channel: 'email' | 'sms'; to: string; subject?: string; text: string }

const body = async (req: IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

/**
 * A stand-in for the capability gateway while an app's tests and boot check run.
 * It sends nothing, takes no money, keeps files in memory, and remembers every message and
 * checkout so a test can read the sign-in code it asked for (GET /_test/messages) and act as
 * the payment provider (GET /_test/checkouts).
 */
export async function startFakeGateway(appName: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const messages: Message[] = []
  const files = new Map<string, { data: Buffer; contentType: string }>()
  const checkouts: { id: string; amountCents: number; reference: string; description: string }[] = []

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://gateway')
    const send = (status: number, payload?: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(payload === undefined ? undefined : JSON.stringify(payload))
    }
    const route = `${req.method} ${url.pathname}`

    if (route === 'GET /_test/messages') return send(200, { messages })
    if (route === 'POST /v1/email' || route === 'POST /v1/sms') {
      const message = JSON.parse((await body(req)).toString()) as { to: string; subject?: string; text: string }
      const sms = route.endsWith('sms')
      messages.push({
        channel: sms ? 'sms' : 'email',
        to: message.to,
        subject: message.subject,
        text: sms ? `${appName}: ${message.text}` : message.text,
      })
      return send(200, { id: `test-${messages.length}` })
    }
    if (route === 'GET /_test/checkouts') return send(200, { checkouts })
    if (route === 'POST /v1/payments/checkout') {
      const asked = JSON.parse((await body(req)).toString()) as { amountCents: number; reference: string; description: string }
      const id = `00000000-0000-4000-8000-${String(checkouts.length + 1).padStart(12, '0')}`
      checkouts.push({ id, amountCents: asked.amountCents, reference: asked.reference, description: asked.description })
      return send(200, { id, url: `https://pay.test/${id}` })
    }
    if (req.method === 'GET' && url.pathname.startsWith('/v1/payments/')) {
      const checkout = checkouts.find((c) => c.id === url.pathname.split('/').at(-1))
      return checkout ? send(200, { ...checkout, status: 'waiting', payer: null }) : send(404, { code: 'no_payment', message: 'No payment with that id.' })
    }
    if (route === 'POST /v1/consents' || route === 'DELETE /v1/consents') return send(204)
    if (route === 'GET /v1/keys/public') return send(200, { keys: {} })
    if (route === 'GET /v1/privacy') return send(200, { business: 'Test business', notice: null })
    if (route === 'POST /v1/privacy/requests') return send(200, { id: 'request-1' })
    if (route === 'GET /v1/storage') {
      const prefix = url.searchParams.get('prefix') ?? ''
      const objects = [...files].filter(([key]) => key.startsWith(prefix)).map(([key, f]) => ({ key, size: f.data.length }))
      return send(200, { objects })
    }
    if (url.pathname.startsWith('/v1/storage/')) {
      const key = decodeURIComponent(url.pathname.slice('/v1/storage/'.length))
      if (req.method === 'PUT') {
        files.set(key, { data: await body(req), contentType: req.headers['content-type'] ?? 'application/octet-stream' })
        return send(204)
      }
      if (req.method === 'DELETE') {
        files.delete(key)
        return send(204)
      }
      const file = files.get(key)
      if (!file) return send(404, { code: 'no_file', message: 'No file under that key.' })
      res.writeHead(200, { 'content-type': file.contentType })
      return res.end(file.data)
    }
    return send(404, { code: 'not_found', message: `The stand-in gateway has no ${route}` })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
