import { schema } from '@bms/db'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import type { ShareService } from './service'

/** What the Share popup and the Test/Live switch call, and what the edge asks before it serves a Test version. */

// __Host- ties the cookie to the one preview address it was set on. SameSite=None lets it travel
// when the studio shows the app in a frame; Partitioned keeps that copy apart from any other site's.
const COOKIE = '__Host-bms_preview'

const refused = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Private test version</title>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#0A0F1A;background:#F6F7F9">
<main style="max-width:360px;padding:24px;text-align:center"><h1 style="margin:0;font-size:18px">This test version is private</h1>
<p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:#5A6472">Ask the owner for a test link to try it.</p></main></body></html>`

export function shareRoutes(app: FastifyInstance, share: ShareService) {
  app.get<{ Params: { id: string } }>('/api/apps/:id/share', async (req) => share.share(member(req), req.params.id))

  app.put<{ Params: { id: string } }>('/api/apps/:id/test-link', async (req) => {
    const { on } = z.object({ on: z.boolean() }).parse(req.body)
    return share.setTestLink(member(req, 'editor'), req.params.id, on)
  })

  app.put<{ Params: { id: string } }>('/api/apps/:id/env', async (req) => {
    const { env } = z.object({ env: z.enum(schema.environments) }).parse(req.body)
    await share.setEnv(member(req), req.params.id, env)
    return { env }
  })

  // The edge calls this for every request to a preview address, with the visitor's own headers.
  // A token in the address is swapped for a cookie, so it is in the address bar only once.
  app.get('/api/edge/preview', { logLevel: 'warn' }, async (req, reply) => {
    const host = String(req.headers['x-forwarded-host'] ?? '')
    // The first label is the app's address; "--v" marks an old version on show.
    const slug = host.split('.')[0]!.replace(/--v$/, '')
    const url = new URL(String(req.headers['x-forwarded-uri'] ?? '/'), 'https://preview.invalid')

    const offered = url.searchParams.get('t')
    const seconds = offered ? await share.opens(slug, offered) : 0
    if (offered && seconds) {
      url.searchParams.delete('t')
      return reply
        .code(302)
        .header('set-cookie', `${COOKIE}=${offered}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${seconds}`)
        .header('location', `${url.pathname}${url.search}`)
        .header('cache-control', 'no-store')
        .send()
    }

    const cookie = (req.headers.cookie ?? '')
      .split(';')
      .map((part) => part.trim().split('='))
      .find(([name]) => name === COOKIE)?.[1]
    if (cookie && (await share.opens(slug, cookie))) return reply.code(200).send()
    return reply.code(403).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(refused)
  })
}
