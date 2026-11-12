import { schema, type Db } from '@bms/db'
import { darkEnoughForWhite, pairingFonts, validateManifest } from '@bmslab/sdk/manifest'
import { and, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import type { AppsConfig } from '../../core/config'
import type { DomainService } from '../domains/service'
import { nothingHere, oneMoment, takingABreak, unavailable } from './pages'
import type { Edge } from './service'

/**
 * What the edge asks the platform. Neither route is behind sign-in: the edge passes on
 * requests from the public.
 */
export function edgeRoutes(app: FastifyInstance, deps: { db: Db; config: AppsConfig; edge: Edge; domains: DomainService }) {
  const { db, config, edge, domains } = deps

  // A request for an address the edge has no app route for. The platform answers with the
  // page that fits: the app is offline or paused, its route is still on its way, or nothing is there.
  app.all('/api/edge/page', { logLevel: 'warn' }, async (req, reply) => {
    const host = (req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '')
    const html = (status: number, body: string, retryAfter?: number) => {
      if (retryAfter) reply.header('retry-after', retryAfter)
      return reply.code(status).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(body)
    }
    const route = (await edge.routes()).find((r) => r.host === host)
    if (!route) return html(404, nothingHere(host, config.STUDIO_URL))

    if (route.kind !== 'page') {
      // The app should be reachable: the edge has not been given this route yet. It is on its way.
      void edge.sync().catch(() => undefined)
      return html(503, oneMoment(), 3)
    }

    const [found] = await db
      .select({ app: schema.apps, workspace: schema.workspaces, manifest: schema.appEnvs.manifest })
      .from(schema.apps)
      .leftJoin(schema.workspaces, eq(schema.workspaces.id, schema.apps.workspaceId))
      .leftJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
      .where(eq(schema.apps.id, route.appId))
      .limit(1)
    // Taken offline by BMS Lab: a neutral page, whatever the owner has set.
    if (found?.app.offlineAt && found.manifest) return html(503, unavailable(host, config.STUDIO_URL))
    // An app that has an address and nothing published looks, to the public, like no app at all.
    if (!found?.app.pausedAt || !found.manifest) return html(404, nothingHere(host, config.STUDIO_URL))
    const manifest = validateManifest(found.manifest)
    const theme = manifest.ok ? manifest.manifest.theme : null
    return html(
      503,
      takingABreak({
        name: found.app.businessName ?? found.app.name,
        accent: theme ? darkEnoughForWhite(theme.primary) : '#003560',
        font: theme ? pairingFonts[theme.font].body : '',
        phone: found.workspace?.phone ?? null,
        town: found.workspace?.town ?? null,
      }),
      3600,
    )
  })

  // Caddy asks this before it gets a certificate for a client's domain: yes only for one that is verified.
  app.get<{ Querystring: { domain?: string } }>('/api/edge/tls', { logLevel: 'warn' }, async (req, reply) =>
    reply.code((await domains.serves(req.query.domain ?? '')) ? 200 : 404).send(),
  )
}
