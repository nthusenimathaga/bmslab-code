import { lookup } from 'node:dns/promises'
import { readFile } from 'node:fs/promises'
import { schema, type Db } from '@bms/db'
import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import type { AppsConfig } from '../../core/config'

/**
 * The edge's routes to published apps, written from the platform database.
 *
 * Caddy starts from its own Caddyfile, which knows the studio and the Test previews. The
 * platform fills that same file in with one route per live address and loads the result
 * into every Caddy through its admin port: when something changes, and every few seconds
 * besides, so a Caddy that restarted has its routes back at once. Loading a config that has
 * not changed does nothing.
 *
 * Only an address that should reach a running app gets a route. Anything else under the apps
 * domain falls through to the platform, which answers with the right page for it.
 */

/** What the edge does with a request for one address. */
export type Route = { host: string; appId: string } & (
  | { kind: 'app'; version: number }
  /** Another of the app's addresses: send the visitor to its primary one. */
  | { kind: 'redirect'; to: string }
  /** Paused, taken offline or not published: the platform answers with a page. */
  | { kind: 'page' }
)

/** A hostname that is safe to write into the edge's config: lowercase labels and dots, nothing else. */
export const HOSTNAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

const APPS_MARK = '# <apps>'
const DOMAINS_MARK = '# <domains>'

/** Fill the edge's Caddyfile in with the routes. Its snippets (live_app, platform_page, client_site) do the work. */
export function renderCaddyfile(base: string, routes: Route[], appsDomain: string): string {
  if (!base.includes(APPS_MARK) || !base.includes(DOMAINS_MARK)) throw new Error('The edge’s Caddyfile has no place for the apps’ routes')
  const own = (host: string) => host.endsWith(`.${appsDomain}`)
  // Everything written into the config comes from the database, so it is checked here once more.
  const safe = routes.filter((r) => HOSTNAME.test(r.host) && /^[a-z0-9]+$/.test(r.appId) && (r.kind !== 'redirect' || HOSTNAME.test(r.to)))
  const does = (r: Route) =>
    r.kind === 'app' ? `import live_app ${r.appId} ${Math.floor(r.version)}` : r.kind === 'redirect' ? `redir https://${r.to}{uri} 308` : 'import platform_page'

  // Addresses under the apps domain share its site and its wildcard certificate.
  const apps = safe
    .filter((r) => own(r.host) && r.kind !== 'page')
    .map((r, i) => `\t@app${i} host ${r.host}\n\thandle @app${i} {\n\t\t${does(r)}\n\t}`)
    .join('\n')
  // A client's own domain is a site of its own, with its own certificate.
  const domains = safe
    .filter((r) => !own(r.host))
    .map((r) => `${r.host} {\n\timport client_site\n\t${does(r)}\n}`)
    .join('\n\n')
  return base.replace(APPS_MARK, apps).replace(DOMAINS_MARK, domains)
}

export function createEdge(db: Db, config: AppsConfig) {
  const defaultHost = (slug: string) => `${slug}.${config.APPS_DOMAIN}`

  /** Every address that leads to an app, and what the edge does with a request for it. */
  async function routes(): Promise<Route[]> {
    const apps = await db
      .select({ id: schema.apps.id, slug: schema.apps.slug, pausedAt: schema.apps.pausedAt, offlineAt: schema.apps.offlineAt, primaryHost: schema.apps.primaryHost, version: schema.appEnvs.version })
      .from(schema.apps)
      .leftJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
      .where(and(isNotNull(schema.apps.slug), isNull(schema.apps.deletedAt)))
    const verified = await db.select({ host: schema.domains.host, appId: schema.domains.appId }).from(schema.domains).where(isNotNull(schema.domains.verifiedAt))

    return apps.flatMap((app): Route[] => {
      const domains = verified.filter((d) => d.appId === app.id).map((d) => d.host)
      const hosts = [defaultHost(app.slug!), ...domains]
      const primary = app.primaryHost && domains.includes(app.primaryHost) ? app.primaryHost : hosts[0]!
      return hosts.map((host) => {
        if (app.version === null || app.pausedAt || app.offlineAt) return { host, appId: app.id, kind: 'page' }
        return host === primary ? { host, appId: app.id, kind: 'app', version: app.version } : { host, appId: app.id, kind: 'redirect', to: primary }
      })
    })
  }

  async function load() {
    const text = renderCaddyfile(await readFile(config.EDGE_CADDYFILE, 'utf8'), await routes(), config.APPS_DOMAIN)
    const [name, port] = config.EDGE_ADMIN.split(':')
    // One address for every Caddy: on real servers there is one on each public node.
    const edges = await lookup(name!, { all: true, family: 4 })
    if (!edges.length) throw new Error('There is no edge to load routes into')
    await Promise.all(
      edges.map(async ({ address }) => {
        const res = await fetch(`http://${address}:${port}/load`, {
          method: 'POST',
          // Caddy's admin port answers only a caller that gives the origin its config names.
          headers: { 'content-type': 'text/caddyfile', origin: `http://${config.EDGE_ADMIN}` },
          body: text,
          signal: AbortSignal.timeout(30_000),
        })
        if (!res.ok) throw new Error(`The edge at ${address} did not take its routes: ${res.status} ${await res.text()}`)
      }),
    )
  }

  let queue: Promise<void> = Promise.resolve()

  return {
    defaultHost,
    routes,

    /** Load the routes into every edge now. Calls run one after another, each with the newest routes. */
    sync(): Promise<void> {
      queue = queue.catch(() => undefined).then(load)
      return queue
    },

    /** Keep the edges in step, whatever restarts. Gives back how to stop. */
    start(log: { warn: (o: unknown, msg: string) => void }) {
      const tick = () => void this.sync().catch((err: unknown) => log.warn({ err }, 'the edge could not be given its routes'))
      const timer = setInterval(tick, 10_000)
      tick()
      return () => clearInterval(timer)
    },
  }
}

export type Edge = ReturnType<typeof createEdge>
